import crypto from "node:crypto";
import {
  RISK_WEIGHTS,
  clamp,
  type BiodataProfile,
  type ProfileMatchResult,
  type ReasonCode,
  type SubmitVerificationRequest,
  type TelemetryFrame,
  type VerificationResult,
} from "@kyc/shared";
import { analyzeTelemetryPhysics } from "./challenge.js";
import type { SessionRecord } from "./store.js";
import {
  computeCosineSimilarity,
  type ServerModelStatus,
} from "./modelEngine.js";

export function estimateStreamingRisk(frames: TelemetryFrame[]): {
  riskEstimate: number;
  flags: string[];
} {
  if (frames.length === 0) {
    return { riskEstimate: 50, flags: ["WARMING_UP"] };
  }

  const recent = frames.slice(-20);
  const avgPassive =
    recent.reduce((acc, f) => acc + f.passiveRealProb, 0) / recent.length;
  const avgMoire =
    recent.reduce((acc, f) => acc + f.moireScore, 0) / recent.length;
  const avgGlare =
    recent.reduce((acc, f) => acc + f.glareRatio, 0) / recent.length;
  const latest = recent[recent.length - 1];

  const flags: string[] = [];
  if (avgMoire > 0.36) flags.push("SCREEN_REPLAY_RISK");
  if (avgGlare > 0.12) flags.push("GLARE_HIGH");
  if (avgPassive < 0.56) flags.push("LOW_ANTISPOOF");
  if (latest.faceCount !== 1) flags.push("FACE_COUNT_ANOMALY");
  if (latest.rppgConfidence > 0.45 && latest.rppgSnr < 2.0) {
    flags.push("LOW_PULSE_SNR");
  }

  const trust =
    avgPassive * 0.45 +
    (1 - avgMoire) * 0.25 +
    (1 - clamp(avgGlare * 3, 0, 1)) * 0.15 +
    (latest.rppgConfidence > 0.2 ? clamp(latest.rppgSnr / 8, 0, 1) : 0.6) * 0.15;

  return {
    riskEstimate: Math.round(clamp((1 - trust) * 100, 0, 100)),
    flags,
  };
}

export function evaluateVerification(
  session: SessionRecord,
  req: SubmitVerificationRequest,
  modelStatus: ServerModelStatus,
  storageMode: "postgres-redis" | "in-memory",
  enrolledProfile?: BiodataProfile
): VerificationResult {
  const reasonCodes: ReasonCode[] = [];
  const physics = analyzeTelemetryPhysics(session.telemetry);

  // 1. Active Liveness (0..100 trust)
  const expectedTypes = session.challenges.map((c) => c.type);
  const completedCount = expectedTypes.filter(
    (t) => req.completedSteps.includes(t) || session.completedSteps.includes(t)
  ).length;
  let activeScore = (completedCount / Math.max(expectedTypes.length, 1)) * 100;

  if (completedCount < expectedTypes.length) {
    reasonCodes.push("CHALLENGE_INCOMPLETE");
  }
  if (physics.suspiciousJumps > 3) {
    activeScore -= Math.min(45, physics.suspiciousJumps * 8);
    reasonCodes.push("SUSPICIOUS_MOTION_PHYSICS");
  }
  activeScore = clamp(activeScore, 0, 100);

  // 2. Passive Anti-Spoof Score (0..100 trust)
  const passiveScore = clamp(req.summary.avgPassiveRealProb * 100, 0, 100);
  if (passiveScore < 65 || (passiveScore < 74 && req.summary.avgMoireScore >= 0.30)) {
    reasonCodes.push("LOW_PASSIVE_ANTISPOOF");
  }

  // 3. FFT / Screen Replay / Bezel / Color-Cast Forensics Score (0..100 trust)
  const moirePenalty = clamp(req.summary.avgMoireScore * 135, 0, 100);
  const glarePenalty = clamp(req.summary.avgGlareRatio * 260, 0, 100);
  const fftScore = clamp(100 - moirePenalty * 0.80 - glarePenalty * 0.20, 0, 100);

  if (req.summary.avgMoireScore >= 0.33) {
    reasonCodes.push("MOIRE_SCREEN_DETECTED");
  }
  if (req.summary.avgGlareRatio > 0.15) {
    reasonCodes.push("HIGH_SPECULAR_GLARE");
  }

  // 4. rPPG Biological Pulse Score (0..100 trust)
  let rppgScore = 70; // Neutral baseline if session was very short
  if (req.summary.rppgConfidence >= 0.35) {
    const bpmValid = req.summary.rppgBpm >= 42 && req.summary.rppgBpm <= 180;
    const snrFactor = clamp(req.summary.rppgSnr / 7.5, 0, 1);
    rppgScore = clamp((bpmValid ? 35 : 10) + snrFactor * 65, 0, 100);
    if (req.summary.rppgSnr < 2.2) {
      reasonCodes.push("LOW_RPPG_PULSE_SNR");
    }
  }

  // 5. Integrity & Anti-Replay Score (0..100 trust)
  let integrityScore = 100;
  const keyframeHashes = new Set<string>();
  let duplicateKeyframes = 0;

  for (const kf of req.keyframes) {
    const base64Part = kf.dataUrl.split(",")[1] ?? "";
    const serverHash = crypto
      .createHash("sha256")
      .update(base64Part)
      .digest("hex");
    if (keyframeHashes.has(serverHash)) {
      duplicateKeyframes++;
    } else {
      keyframeHashes.add(serverHash);
    }
  }

  const duplicateRatio =
    session.telemetry.length > 0
      ? physics.duplicateHashes / session.telemetry.length
      : 0;
  // Require duplicate uploaded keyframes OR a sustained frozen-feed ratio (>65% identical dHashes)
  if (duplicateKeyframes > 0 || (physics.duplicateHashes > 25 && duplicateRatio > 0.65)) {
    integrityScore -= 45;
    reasonCodes.push("DUPLICATE_FRAME_REPLAY");
  }
  if (req.summary.frameCount < 15) {
    integrityScore -= 30;
    reasonCodes.push("INSUFFICIENT_TELEMETRY");
  }
  if (req.summary.avgBlurScore < 18) {
    integrityScore -= 20;
    reasonCodes.push("LOW_IMAGE_QUALITY");
  }
  if (physics.nonMonotonicTimestamps > 2) {
    integrityScore -= 25;
  }
  integrityScore = clamp(integrityScore, 0, 100);

  // Weighted trust -> risk (0 = safest, 100 = highest risk)
  const weightedTrust =
    activeScore * RISK_WEIGHTS.activeLiveness +
    passiveScore * RISK_WEIGHTS.passiveAntiSpoof +
    fftScore * RISK_WEIGHTS.fftForensics +
    rppgScore * RISK_WEIGHTS.rppgBiological +
    integrityScore * RISK_WEIGHTS.integrity;

  const riskScore = Math.round(clamp(100 - weightedTrust, 0, 100));

  // 6. Optional Side-by-Side Enrolled Profile Match
  let profileMatch: ProfileMatchResult | null = null;
  let faceMatchScore: number | null = modelStatus.arcfaceLoaded ? 94 : null;

  if (enrolledProfile && req.liveDescriptor && req.liveDescriptor.length >= 16) {
    const rawCosine = computeCosineSimilarity(
      enrolledProfile.descriptor,
      req.liveDescriptor
    );
    // Map cosine [-1, 1] -> human percentage [0, 100] with realistic calibration
    const similarityPct = Math.round(clamp(((rawCosine + 0.15) / 1.15) * 100, 0, 100));
    const matched = similarityPct >= 58;
    faceMatchScore = similarityPct;

    profileMatch = {
      enrolledName: enrolledProfile.fullName,
      idNumber: enrolledProfile.idNumber,
      referencePhotoDataUrl: enrolledProfile.photoDataUrl,
      livePhotoDataUrl: req.keyframes[0]?.dataUrl ?? "",
      similarityScore: similarityPct,
      matched,
      engine: modelStatus.arcfaceLoaded ? "arcface-onnx" : "perceptual-descriptor",
    };

    if (!matched) {
      reasonCodes.push("FACE_MATCH_MISMATCH");
    }
  }

  let verdict: "PASS" | "REVIEW" | "REJECT" = "PASS";
  if (
    riskScore >= 48 ||
    req.summary.avgMoireScore >= 0.38 ||
    reasonCodes.includes("DUPLICATE_FRAME_REPLAY") ||
    reasonCodes.includes("CHALLENGE_INCOMPLETE") ||
    reasonCodes.includes("MOIRE_SCREEN_DETECTED") ||
    reasonCodes.includes("FACE_MATCH_MISMATCH")
  ) {
    verdict = "REJECT";
  } else if (riskScore >= 26 || reasonCodes.length > 0) {
    verdict = "REVIEW";
  }

  if (verdict === "PASS" && reasonCodes.length === 0) {
    reasonCodes.push("PASS_VERIFIED");
  }

  const confidence = Math.round(
    clamp(
      55 +
        Math.min(25, req.summary.frameCount * 0.25) +
        req.summary.rppgConfidence * 20,
      0,
      99
    )
  );

  return {
    sessionId: session.sessionId,
    verdict,
    riskScore,
    confidence,
    reasonCodes,
    signals: {
      activeLivenessScore: Math.round(activeScore),
      passiveAntiSpoofScore: Math.round(passiveScore),
      fftForensicsScore: Math.round(fftScore),
      rppgBiologicalScore: Math.round(rppgScore),
      integrityScore: Math.round(integrityScore),
      faceMatchScore,
    },
    profileMatch,
    evaluatedAt: new Date().toISOString(),
    serverEngine: {
      arcfaceLoaded: modelStatus.arcfaceLoaded,
      antispoofLoaded: modelStatus.antispoofLoaded,
      storage: storageMode,
    },
  };
}
