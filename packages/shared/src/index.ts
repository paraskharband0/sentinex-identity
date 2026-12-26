import { z } from "zod";

export const ChallengeTypeSchema = z.enum([
  "TURN_LEFT",
  "TURN_RIGHT",
  "LOOK_UP",
  "BLINK_TWICE",
  "SMILE",
  "OPEN_MOUTH",
]);

export type ChallengeType = z.infer<typeof ChallengeTypeSchema>;

export interface ChallengeStep {
  index: number;
  type: ChallengeType;
  label: string;
  instruction: string;
  minHoldMs: number;
  timeoutMs: number;
}

export const CHALLENGE_META: Record<
  ChallengeType,
  { label: string; instruction: string; minHoldMs: number; timeoutMs: number }
> = {
  TURN_LEFT: {
    label: "Turn Left",
    instruction: "Slowly turn your head to your left",
    minHoldMs: 450,
    timeoutMs: 12000,
  },
  TURN_RIGHT: {
    label: "Turn Right",
    instruction: "Slowly turn your head to your right",
    minHoldMs: 450,
    timeoutMs: 12000,
  },
  LOOK_UP: {
    label: "Look Up",
    instruction: "Gently tilt your chin upward",
    minHoldMs: 400,
    timeoutMs: 12000,
  },
  BLINK_TWICE: {
    label: "Blink Twice",
    instruction: "Blink naturally two times",
    minHoldMs: 0,
    timeoutMs: 12000,
  },
  SMILE: {
    label: "Smile",
    instruction: "Give a natural smile for a moment",
    minHoldMs: 450,
    timeoutMs: 12000,
  },
  OPEN_MOUTH: {
    label: "Open Mouth",
    instruction: "Open your mouth briefly like saying 'Ah'",
    minHoldMs: 400,
    timeoutMs: 12000,
  },
};

export const HeadPoseSchema = z.object({
  yaw: z.number(),
  pitch: z.number(),
  roll: z.number(),
});

export type HeadPose = z.infer<typeof HeadPoseSchema>;

export const TelemetryFrameSchema = z.object({
  seq: z.number().int().nonnegative(),
  ts: z.number().positive(),
  faceCount: z.number().int().nonnegative(),
  qualityOk: z.boolean(),
  blurScore: z.number().nonnegative(),
  brightness: z.number().min(0).max(255),
  headPose: HeadPoseSchema,
  blinkLeft: z.number().min(0).max(1),
  blinkRight: z.number().min(0).max(1),
  smile: z.number().min(0).max(1),
  jawOpen: z.number().min(0).max(1).optional(),
  passiveRealProb: z.number().min(0).max(1),
  passiveMode: z.enum(["onnx-webgpu", "onnx-wasm", "dsp-heuristic"]),
  moireScore: z.number().min(0).max(1),
  glareRatio: z.number().min(0).max(1),
  rppgBpm: z.number().min(0).max(240),
  rppgSnr: z.number().min(0),
  rppgConfidence: z.number().min(0).max(1),
  activeStepIndex: z.number().int().nonnegative(),
  stepProgress: z.number().min(0).max(1),
  frameHash: z.string().min(8).max(128).optional(),
});

export type TelemetryFrame = z.infer<typeof TelemetryFrameSchema>;

export const KeyframeSubmissionSchema = z.object({
  stepType: z.string(),
  ts: z.number().positive(),
  dataUrl: z.string().startsWith("data:image/"),
  sha256: z.string().length(64),
});

export type KeyframeSubmission = z.infer<typeof KeyframeSubmissionSchema>;

export const SubmitVerificationSchema = z.object({
  sessionId: z.string().uuid(),
  nonce: z.string().min(16),
  completedSteps: z.array(ChallengeTypeSchema).min(1),
  durationMs: z.number().positive(),
  summary: z.object({
    avgPassiveRealProb: z.number().min(0).max(1),
    avgMoireScore: z.number().min(0).max(1),
    avgGlareRatio: z.number().min(0).max(1),
    avgBlurScore: z.number().nonnegative(),
    rppgBpm: z.number().min(0).max(240),
    rppgSnr: z.number().min(0),
    rppgConfidence: z.number().min(0).max(1),
    frameCount: z.number().int().positive(),
    passiveMode: z.enum(["onnx-webgpu", "onnx-wasm", "dsp-heuristic"]),
  }),
  keyframes: z.array(KeyframeSubmissionSchema).min(1).max(6),
  liveDescriptor: z.array(z.number()).max(1024).optional(),
  selectedProfileId: z.string().max(64).optional(),
  clientDigest: z.string().min(16),
});

export const BiodataProfileInputSchema = z.object({
  fullName: z.string().min(2).max(120),
  dob: z.string().min(4).max(32).optional().default(""),
  idNumber: z.string().max(64).optional().default(""),
  email: z.string().email().or(z.literal("")).optional().default(""),
  password: z.string().min(4).max(128).or(z.literal("")).optional().default(""),
  photoDataUrl: z.string().startsWith("data:image/"),
  descriptor: z.array(z.number()).min(16).max(1024),
});

export const LoginAccountSchema = z.object({
  identifier: z.string().min(2).max(120), // Email or STX ID
  password: z.string().min(4).max(128),
});

export type BiodataProfileInput = z.infer<typeof BiodataProfileInputSchema>;

export interface BiodataProfile extends Omit<BiodataProfileInput, "password"> {
  deviceId: string;
  enrolledAt: string;
}

export interface ProfileMatchResult {
  enrolledName: string;
  idNumber: string;
  referencePhotoDataUrl: string;
  livePhotoDataUrl: string;
  similarityScore: number; // 0..100
  matched: boolean;
  engine: "perceptual-descriptor" | "arcface-onnx";
}

export type SubmitVerificationRequest = z.infer<typeof SubmitVerificationSchema>;

export type Verdict = "PASS" | "REVIEW" | "REJECT";

export type ReasonCode =
  | "PASS_VERIFIED"
  | "CHALLENGE_INCOMPLETE"
  | "SUSPICIOUS_MOTION_PHYSICS"
  | "DUPLICATE_FRAME_REPLAY"
  | "LOW_PASSIVE_ANTISPOOF"
  | "MOIRE_SCREEN_DETECTED"
  | "HIGH_SPECULAR_GLARE"
  | "LOW_RPPG_PULSE_SNR"
  | "INSUFFICIENT_TELEMETRY"
  | "SESSION_EXPIRED_OR_REUSED"
  | "LOW_IMAGE_QUALITY"
  | "FACE_MATCH_MISMATCH";

export interface VerificationSignalBreakdown {
  activeLivenessScore: number; // 0..100
  passiveAntiSpoofScore: number; // 0..100
  fftForensicsScore: number; // 0..100
  rppgBiologicalScore: number; // 0..100
  integrityScore: number; // 0..100
  faceMatchScore: number | null; // 0..100 when reference exists
}

export interface VerificationResult {
  sessionId: string;
  verdict: Verdict;
  riskScore: number; // 0 (safest) .. 100 (highest risk)
  confidence: number; // 0..100
  reasonCodes: ReasonCode[];
  signals: VerificationSignalBreakdown;
  profileMatch?: ProfileMatchResult | null;
  evaluatedAt: string;
  serverEngine: {
    arcfaceLoaded: boolean;
    antispoofLoaded: boolean;
    storage: "postgres-redis" | "in-memory";
  };
}

export interface CreateSessionResponse {
  sessionId: string;
  nonce: string;
  expiresAt: string;
  wsUrl: string;
  challenges: ChallengeStep[];
}

export type WsClientMessage =
  | { type: "telemetry"; payload: TelemetryFrame }
  | { type: "step_completed"; stepIndex: number; stepType: ChallengeType; ts: number }
  | { type: "ping"; ts: number };

export type WsServerMessage =
  | { type: "session_ready"; sessionId: string; challenges: ChallengeStep[] }
  | { type: "step_ack"; stepIndex: number; accepted: boolean; reason?: string }
  | { type: "telemetry_ack"; seq: number; serverRiskEstimate: number; flags: string[] }
  | { type: "pong"; ts: number }
  | { type: "error"; message: string };

export const RISK_WEIGHTS = {
  activeLiveness: 0.30,
  passiveAntiSpoof: 0.25,
  fftForensics: 0.20,
  rppgBiological: 0.15,
  integrity: 0.10,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
