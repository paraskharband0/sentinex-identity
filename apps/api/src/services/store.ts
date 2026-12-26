import crypto from "node:crypto";
import { Redis } from "ioredis";
import pg from "pg";
import { computeCosineSimilarity } from "./modelEngine.js";
import type {
  BiodataProfile,
  BiodataProfileInput,
  ChallengeStep,
  ChallengeType,
  TelemetryFrame,
  VerificationResult,
} from "@kyc/shared";

export interface SessionRecord {
  sessionId: string;
  deviceId: string;
  nonce: string;
  challenges: ChallengeStep[];
  status: "PENDING" | "COMPLETED" | "EXPIRED" | "REVOKED";
  createdAt: string;
  expiresAt: string;
  telemetry: TelemetryFrame[];
  completedSteps: ChallengeType[];
  frameHashes: Set<string>;
}

export interface AuditEntry extends VerificationResult {
  deviceId: string;
  frameCount: number;
  durationMs: number;
}

/**
 * Dual-mode, device-isolated store:
 * - Every session & audit entry is scoped strictly to `deviceId` so data from
 *   one device is NEVER returned to another device.
 * - Enforces a single active (PENDING) session per device at a time.
 * - Connects to PostgreSQL (pgvector) + Redis when DATABASE_URL and REDIS_URL
 *   are set and reachable; falls back to in-memory maps otherwise.
 */
export class VerificationStore {
  private sessions = new Map<string, SessionRecord>();
  private profiles = new Map<string, BiodataProfile[]>();
  private globalAccounts = new Map<
    string,
    { profile: BiodataProfile; salt: string; hash: string }
  >();
  private audits: AuditEntry[] = [];

  private hashPassword(password: string, salt?: string): { salt: string; hash: string } {
    const s = salt ?? crypto.randomBytes(16).toString("hex");
    const h = crypto.scryptSync(password, s, 64).toString("hex");
    return { salt: s, hash: h };
  }

  private verifyPassword(password: string, salt: string, expectedHash: string): boolean {
    const { hash } = this.hashPassword(password, salt);
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(expectedHash, "hex"));
  }
  private pgPool: pg.Pool | null = null;
  private redis: Redis | null = null;
  public mode: "postgres-redis" | "in-memory" = "in-memory";

  async init(): Promise<void> {
    const dbUrl = process.env.DATABASE_URL;
    const redisUrl = process.env.REDIS_URL;

    if (!dbUrl || !redisUrl) {
      this.mode = "in-memory";
      return;
    }

    try {
      const pool = new pg.Pool({
        connectionString: dbUrl,
        connectionTimeoutMillis: 2500,
      });
      await pool.query("SELECT 1");

      const redis = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 2500,
        maxRetriesPerRequest: 1,
      });
      await redis.connect();
      await redis.ping();

      this.pgPool = pool;
      this.redis = redis;
      this.mode = "postgres-redis";
    } catch {
      this.mode = "in-memory";
      this.pgPool = null;
      this.redis = null;
    }
  }

  createSession(
    challenges: ChallengeStep[],
    deviceId: string,
    ttlSeconds = 120
  ): SessionRecord {
    // Enforce single active session per device: revoke any previous pending session
    for (const existing of this.sessions.values()) {
      if (existing.deviceId === deviceId && existing.status === "PENDING") {
        existing.status = "REVOKED";
      }
    }

    const now = Date.now();
    const record: SessionRecord = {
      sessionId: crypto.randomUUID(),
      deviceId,
      nonce: crypto.randomBytes(24).toString("hex"),
      challenges,
      status: "PENDING",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      telemetry: [],
      completedSteps: [],
      frameHashes: new Set<string>(),
    };
    this.sessions.set(record.sessionId, record);

    if (this.mode === "postgres-redis" && this.redis && this.pgPool) {
      void this.redis.set(
        `kyc:session:${deviceId}:${record.sessionId}`,
        JSON.stringify({
          nonce: record.nonce,
          deviceId,
          challenges: record.challenges,
          status: record.status,
          expiresAt: record.expiresAt,
        }),
        "EX",
        ttlSeconds
      );
      void this.pgPool
        .query(
          `INSERT INTO kyc_sessions (session_id, nonce, challenges_json, status, created_at, expires_at)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6)
           ON CONFLICT (session_id) DO NOTHING`,
          [
            record.sessionId,
            record.nonce,
            JSON.stringify(record.challenges),
            record.status,
            record.createdAt,
            record.expiresAt,
          ]
        )
        .catch(() => undefined);
    }

    return record;
  }

  getSession(sessionId: string): SessionRecord | undefined {
    const record = this.sessions.get(sessionId);
    if (!record) return undefined;
    if (record.status === "PENDING" && Date.now() > new Date(record.expiresAt).getTime()) {
      record.status = "EXPIRED";
    }
    return record;
  }

  appendTelemetry(sessionId: string, frame: TelemetryFrame): boolean {
    const record = this.getSession(sessionId);
    if (!record || record.status !== "PENDING") return false;
    if (record.telemetry.length < 1800) {
      record.telemetry.push(frame);
    }
    if (frame.frameHash) {
      record.frameHashes.add(frame.frameHash);
    }
    return true;
  }

  recordCompletedStep(sessionId: string, stepType: ChallengeType): boolean {
    const record = this.getSession(sessionId);
    if (!record || record.status !== "PENDING") return false;
    if (!record.completedSteps.includes(stepType)) {
      record.completedSteps.push(stepType);
    }
    return true;
  }

  completeSession(sessionId: string): void {
    const record = this.sessions.get(sessionId);
    if (record) {
      record.status = "COMPLETED";
      if (this.mode === "postgres-redis" && this.redis && this.pgPool) {
        void this.redis.del(`kyc:session:${record.deviceId}:${sessionId}`);
        void this.pgPool
          .query(`UPDATE kyc_sessions SET status = 'COMPLETED' WHERE session_id = $1`, [
            sessionId,
          ])
          .catch(() => undefined);
      }
    }
  }

  saveAudit(entry: AuditEntry): void {
    this.audits.unshift(entry);
    if (this.audits.length > 500) {
      this.audits.length = 500;
    }

    if (this.mode === "postgres-redis" && this.pgPool) {
      void this.pgPool
        .query(
          `INSERT INTO audit_logs
             (session_id, verdict, risk_score, confidence, reason_codes, signals_json, metadata_json, evaluated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8)`,
          [
            entry.sessionId,
            entry.verdict,
            entry.riskScore,
            entry.confidence,
            JSON.stringify(entry.reasonCodes),
            JSON.stringify(entry.signals),
            JSON.stringify({
              deviceId: entry.deviceId,
              frameCount: entry.frameCount,
              durationMs: entry.durationMs,
            }),
            entry.evaluatedAt,
          ]
        )
        .catch(() => undefined);
    }
  }

  listAuditsForDevice(deviceId: string, limit = 50): AuditEntry[] {
    return this.audits.filter((a) => a.deviceId === deviceId).slice(0, limit);
  }

  clearAuditsForDevice(deviceId: string): number {
    const before = this.audits.length;
    this.audits = this.audits.filter((a) => a.deviceId !== deviceId);
    return before - this.audits.length;
  }

  getAuditForDevice(sessionId: string, deviceId: string): AuditEntry | undefined {
    return this.audits.find(
      (a) => a.sessionId === sessionId && a.deviceId === deviceId
    );
  }

  findDuplicateIdentity(
    deviceId: string,
    descriptor: number[],
    email?: string
  ): {
    kind: "FACE" | "EMAIL";
    existing: BiodataProfile;
    similarityPct: number;
  } | null {
    const list = this.profiles.get(deviceId) ?? [];
    const normEmail = email?.trim().toLowerCase();

    for (const existing of list) {
      if (normEmail && existing.email && existing.email.toLowerCase() === normEmail) {
        return { kind: "EMAIL", existing, similarityPct: 100 };
      }
      if (descriptor.length >= 16 && existing.descriptor.length >= 16) {
        const sim = computeCosineSimilarity(existing.descriptor, descriptor);
        const pct = Math.round(Math.max(0, Math.min(100, sim * 100)));
        // High structural face match blocks creating a second ID with the same person
        if (pct >= 84) {
          return { kind: "FACE", existing, similarityPct: pct };
        }
      }
    }
    return null;
  }

  saveProfile(deviceId: string, input: BiodataProfileInput): BiodataProfile {
    const year = new Date().getFullYear();
    const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
    const idNumber = input.idNumber?.trim() || `STX-${year}-${rand}`;
    const { password, ...safeInput } = input;
    const profile: BiodataProfile = {
      ...safeInput,
      idNumber,
      deviceId,
      enrolledAt: new Date().toISOString(),
    };
    const list = this.profiles.get(deviceId) ?? [];
    const filtered = list.filter((p) => p.idNumber !== idNumber);
    filtered.unshift(profile);
    this.profiles.set(deviceId, filtered.slice(0, 100));

    // Store salted scrypt hash in global cross-device registry when password is set
    if (password && password.trim().length >= 4) {
      const { salt, hash } = this.hashPassword(password.trim());
      this.globalAccounts.set(idNumber.toUpperCase(), { profile, salt, hash });
    }

    return profile;
  }

  /**
   * Authenticates an enrolled user from ANY device using their
   * Email OR STX-YYYY-XXXXXX ID + Password, then unlocks that profile on
   * the calling device without exposing any other user's data.
   */
  loginWithPassword(
    deviceId: string,
    identifier: string,
    password: string
  ): BiodataProfile | null {
    const needle = identifier.trim().toLowerCase();
    for (const record of this.globalAccounts.values()) {
      const matchId = record.profile.idNumber.toLowerCase() === needle;
      const matchEmail =
        Boolean(record.profile.email) &&
        record.profile.email!.toLowerCase() === needle;
      if (matchId || matchEmail) {
        if (!this.verifyPassword(password.trim(), record.salt, record.hash)) {
          return null;
        }
        // Attach unlocked profile to the new device's session list
        const list = this.profiles.get(deviceId) ?? [];
        const next = [
          record.profile,
          ...list.filter((p) => p.idNumber !== record.profile.idNumber),
        ];
        this.profiles.set(deviceId, next.slice(0, 100));
        return record.profile;
      }
    }
    return null;
  }

  listProfilesForDevice(deviceId: string, query?: string): BiodataProfile[] {
    const list = this.profiles.get(deviceId) ?? [];
    const q = query?.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.idNumber.toLowerCase().includes(q) ||
        (p.email ?? "").toLowerCase().includes(q)
    );
  }

  getProfileForDevice(deviceId: string, idNumber?: string): BiodataProfile | undefined {
    const list = this.profiles.get(deviceId) ?? [];
    if (idNumber) {
      return list.find((p) => p.idNumber === idNumber);
    }
    return list[0];
  }

  deleteProfileForDevice(deviceId: string, idNumber?: string): boolean {
    if (!idNumber) {
      return this.profiles.delete(deviceId);
    }
    const list = this.profiles.get(deviceId) ?? [];
    const next = list.filter((p) => p.idNumber !== idNumber);
    this.profiles.set(deviceId, next);
    return next.length !== list.length;
  }

  async close(): Promise<void> {
    if (this.redis) await this.redis.quit().catch(() => undefined);
    if (this.pgPool) await this.pgPool.end().catch(() => undefined);
  }
}
