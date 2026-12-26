import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import {
  BiodataProfileInputSchema,
  LoginAccountSchema,
  SubmitVerificationSchema,
  TelemetryFrameSchema,
  type CreateSessionResponse,
  type WsClientMessage,
  type WsServerMessage,
} from "@kyc/shared";
import { generateChallenges } from "./services/challenge.js";
import {
  evaluateFaceMatchStatus,
  inspectServerModels,
} from "./services/modelEngine.js";
import { estimateStreamingRisk, evaluateVerification } from "./services/riskEngine.js";
import { VerificationStore } from "./services/store.js";

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";

function getDeviceIdFromRequest(req: FastifyRequest): string | null {
  const header = req.headers["x-device-id"];
  if (typeof header === "string" && header.trim().length >= 8) {
    return header.trim().slice(0, 64);
  }
  return null;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
  ".task": "application/octet-stream",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const app = Fastify({
  logger: { level: "info" },
  bodyLimit: 20 * 1024 * 1024,
});

const store = new VerificationStore();
await store.init();
const modelStatus = inspectServerModels();

await app.register(cors, {
  origin: true,
  credentials: true,
  allowedHeaders: ["Content-Type", "x-device-id"],
});

await app.register(rateLimit, {
  max: 200,
  timeWindow: "1 minute",
});

await app.register(websocket);

// Shared route handlers mounted on BOTH root (/health, /sessions, /audit)
// and Vite-compatible prefixes (/api/*, /ws/*) for seamless single-service hosting.
const healthHandler = async () => ({
  status: "ok",
  isolation: "per-device",
  storage: store.mode,
  models: {
    arcfaceLoaded: modelStatus.arcfaceLoaded,
    antispoofLoaded: modelStatus.antispoofLoaded,
  },
  timestamp: new Date().toISOString(),
});

const createSessionHandler = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<CreateSessionResponse> => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) {
    return reply.code(400).send({ error: "MISSING_DEVICE_ID" }) as never;
  }

  const challenges = generateChallenges(4);
  const session = store.createSession(challenges, deviceId, 120);
  const hostHeader = request.headers.host ?? `localhost:${PORT}`;
  const fwdProto = request.headers["x-forwarded-proto"];
  const isHttps =
    request.protocol === "https" ||
    fwdProto === "https" ||
    (Array.isArray(fwdProto) && fwdProto.includes("https"));
  const wsProto = isHttps ? "wss" : "ws";

  reply.code(201);
  return {
    sessionId: session.sessionId,
    nonce: session.nonce,
    expiresAt: session.expiresAt,
    wsUrl: `${wsProto}://${hostHeader}/ws/sessions/${session.sessionId}/stream?nonce=${session.nonce}&deviceId=${encodeURIComponent(deviceId)}`,
    challenges: session.challenges,
  };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const streamHandler = (socket: any, request: FastifyRequest) => {
  const params = request.params as { id: string };
  const query = request.query as { nonce?: string; deviceId?: string };
  const session = store.getSession(params.id);

  const send = (msg: WsServerMessage) => {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(msg));
    }
  };

  if (
    !session ||
    session.status !== "PENDING" ||
    session.nonce !== query.nonce ||
    !query.deviceId ||
    session.deviceId !== query.deviceId
  ) {
    send({
      type: "error",
      message: "Invalid, expired, revoked, or wrong-device session.",
    });
    socket.close(1008, "Invalid session");
    return;
  }

  send({
    type: "session_ready",
    sessionId: session.sessionId,
    challenges: session.challenges,
  });

  socket.on("message", (raw: Buffer | string) => {
    try {
      const parsed = JSON.parse(raw.toString()) as WsClientMessage;

      if (parsed.type === "ping") {
        send({ type: "pong", ts: Date.now() });
        return;
      }

      if (parsed.type === "step_completed") {
        const accepted = store.recordCompletedStep(session.sessionId, parsed.stepType);
        send({
          type: "step_ack",
          stepIndex: parsed.stepIndex,
          accepted,
          reason: accepted ? undefined : "SESSION_INACTIVE",
        });
        return;
      }

      if (parsed.type === "telemetry") {
        const check = TelemetryFrameSchema.safeParse(parsed.payload);
        if (!check.success) {
          send({ type: "error", message: "Malformed telemetry frame." });
          return;
        }
        store.appendTelemetry(session.sessionId, check.data);
        const { riskEstimate, flags } = estimateStreamingRisk(session.telemetry);
        send({
          type: "telemetry_ack",
          seq: check.data.seq,
          serverRiskEstimate: riskEstimate,
          flags,
        });
      }
    } catch {
      send({ type: "error", message: "Invalid JSON payload." });
    }
  });
};

const submitHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) {
    return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  }

  const params = request.params as { id: string };
  const parsed = SubmitVerificationSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.code(400).send({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
  }

  const body = parsed.data;
  if (body.sessionId !== params.id) {
    return reply.code(400).send({ error: "SESSION_ID_MISMATCH" });
  }

  const session = store.getSession(params.id);
  if (
    !session ||
    session.status !== "PENDING" ||
    session.nonce !== body.nonce ||
    session.deviceId !== deviceId
  ) {
    return reply.code(409).send({
      error: "SESSION_EXPIRED_OR_REUSED",
      reasonCodes: ["SESSION_EXPIRED_OR_REUSED"],
    });
  }

  const enrolledProfile = store.getProfileForDevice(
    deviceId,
    body.selectedProfileId || undefined
  );
  const result = evaluateVerification(
    session,
    body,
    modelStatus,
    store.mode,
    enrolledProfile
  );
  store.completeSession(session.sessionId);
  store.saveAudit({
    ...result,
    deviceId,
    frameCount: body.summary.frameCount,
    durationMs: body.durationMs,
  });

  return reply.code(200).send(result);
};

const listAuditHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) {
    return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  }
  return {
    items: store.listAuditsForDevice(deviceId, 50),
    storage: store.mode,
    scope: "device-only",
  };
};

const clearAuditHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) {
    return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  }
  const removed = store.clearAuditsForDevice(deviceId);
  return { cleared: removed, scope: "device-only" };
};

const getAuditByIdHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) {
    return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  }
  const params = request.params as { id: string };
  const entry = store.getAuditForDevice(params.id, deviceId);
  if (!entry) {
    return reply.code(404).send({ error: "NOT_FOUND" });
  }
  return entry;
};

const faceMatchHandler = async (request: FastifyRequest) => {
  const body = (request.body ?? {}) as {
    referenceEmbedding?: number[];
    liveEmbedding?: number[];
  };
  return evaluateFaceMatchStatus(
    modelStatus,
    body.referenceEmbedding,
    body.liveEmbedding
  );
};

const saveProfileHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  const parsed = BiodataProfileInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
  }
  // Anti-Sybil / Duplicate-ID Scammer Guard:
  // Blocks registering multiple IDs with the same face or email on this device.
  const duplicate = store.findDuplicateIdentity(
    deviceId,
    parsed.data.descriptor,
    parsed.data.email
  );
  if (duplicate) {
    return reply.code(409).send({
      error:
        duplicate.kind === "FACE"
          ? "DUPLICATE_IDENTITY_BLOCKED"
          : "DUPLICATE_EMAIL_BLOCKED",
      message:
        duplicate.kind === "FACE"
          ? `This face is already registered (${duplicate.similarityPct}% match) under "${duplicate.existing.fullName}" (${duplicate.existing.idNumber}). Multiple IDs are blocked.`
          : `This email is already registered under "${duplicate.existing.fullName}" (${duplicate.existing.idNumber}). Multiple IDs are blocked.`,
      existingName: duplicate.existing.fullName,
      existingId: duplicate.existing.idNumber,
      existingPhotoDataUrl: duplicate.existing.photoDataUrl,
      similarityScore: duplicate.similarityPct,
      kind: duplicate.kind,
    });
  }

  const saved = store.saveProfile(deviceId, parsed.data);
  return reply.code(201).send({ profile: saved });
};

const getProfileHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  const profile = store.getProfileForDevice(deviceId) ?? null;
  return { profile };
};

const listProfilesHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  const q = (request.query as { q?: string } | undefined)?.q;
  const profiles = store.listProfilesForDevice(deviceId, q);
  return { items: profiles };
};

const deleteProfileHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  const params = request.params as { idNumber?: string } | undefined;
  const removed = store.deleteProfileForDevice(deviceId, params?.idNumber);
  return { deleted: removed };
};

const loginAccountHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  const deviceId = getDeviceIdFromRequest(request);
  if (!deviceId) return reply.code(400).send({ error: "MISSING_DEVICE_ID" });
  const parsed = LoginAccountSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "INVALID_CREDENTIALS_FORMAT" });
  }
  const profile = store.loginWithPassword(
    deviceId,
    parsed.data.identifier,
    parsed.data.password
  );
  if (!profile) {
    return reply.code(401).send({
      error: "INVALID_LOGIN",
      message: "Incorrect Email/ID or password. Note: accounts are protected with a password for cross-device login.",
    });
  }
  return { profile };
};

// Mount on root paths
app.get("/health", healthHandler);
app.post("/sessions", createSessionHandler);
app.get("/sessions/:id/stream", { websocket: true }, streamHandler);
app.post("/sessions/:id/submit", submitHandler);
app.post("/verify/match", faceMatchHandler);
app.post("/profile", saveProfileHandler);
app.get("/profile", getProfileHandler);
app.get("/profiles", listProfilesHandler);
app.delete("/profile", deleteProfileHandler);
app.delete("/profile/:idNumber", deleteProfileHandler);
app.post("/auth/login", loginAccountHandler);
app.get("/audit", listAuditHandler);
app.delete("/audit", clearAuditHandler);
app.get("/sessions/:id/audit", getAuditByIdHandler);

// Mount on /api & /ws prefixes (matches frontend fetch/WebSocket URLs in production)
app.get("/api/health", healthHandler);
app.post("/api/sessions", createSessionHandler);
app.get("/ws/sessions/:id/stream", { websocket: true }, streamHandler);
app.post("/api/sessions/:id/submit", submitHandler);
app.post("/api/verify/match", faceMatchHandler);
app.post("/api/profile", saveProfileHandler);
app.get("/api/profile", getProfileHandler);
app.get("/api/profiles", listProfilesHandler);
app.delete("/api/profile", deleteProfileHandler);
app.delete("/api/profile/:idNumber", deleteProfileHandler);
app.post("/api/auth/login", loginAccountHandler);
app.get("/api/audit", listAuditHandler);
app.delete("/api/audit", clearAuditHandler);
app.get("/api/sessions/:id/audit", getAuditByIdHandler);

// Serve built React SPA from apps/web/dist when present (single-service production deploy)
const webDistCandidates = [
  path.resolve(process.cwd(), "apps/web/dist"),
  path.resolve(process.cwd(), "../web/dist"),
];
const webDist = webDistCandidates.find((p) => fs.existsSync(path.join(p, "index.html")));

if (webDist) {
  app.log.info(`Serving static frontend from ${webDist}`);

  app.setNotFoundHandler(async (request, reply) => {
    const reqPath = request.url.split("?")[0] ?? "/";
    if (
      reqPath.startsWith("/api/") ||
      reqPath.startsWith("/ws/") ||
      reqPath.startsWith("/sessions") ||
      reqPath.startsWith("/audit")
    ) {
      return reply.code(404).send({ error: "NOT_FOUND" });
    }

    const safePath = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, "");
    const candidate = path.join(webDist, safePath === "/" ? "index.html" : safePath);

    const filePath =
      fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(webDist, "index.html");

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    reply.header("Content-Type", contentType);
    if (ext !== ".html") {
      reply.header("Cache-Control", "public, max-age=31536000, immutable");
    }
    return reply.send(fs.createReadStream(filePath));
  });
}

app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
