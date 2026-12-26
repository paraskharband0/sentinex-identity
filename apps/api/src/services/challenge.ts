import crypto from "node:crypto";
import {
  CHALLENGE_META,
  type ChallengeStep,
  type ChallengeType,
  type TelemetryFrame,
} from "@kyc/shared";

const CHALLENGE_POOL: ChallengeType[] = [
  "TURN_LEFT",
  "TURN_RIGHT",
  "LOOK_UP",
  "BLINK_TWICE",
  "SMILE",
  "OPEN_MOUTH",
];

export function generateChallenges(count = 3): ChallengeStep[] {
  const pool = [...CHALLENGE_POOL];
  const selected: ChallengeType[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = crypto.randomInt(0, pool.length);
    const [picked] = pool.splice(idx, 1);
    selected.push(picked);
  }

  return selected.map((type, index) => ({
    index,
    type,
    ...CHALLENGE_META[type],
  }));
}

export interface MotionAnalysis {
  suspiciousJumps: number;
  maxAngularVelocityDegPerSec: number;
  duplicateHashes: number;
  nonMonotonicTimestamps: number;
}

export function analyzeTelemetryPhysics(frames: TelemetryFrame[]): MotionAnalysis {
  let suspiciousJumps = 0;
  let maxAngularVelocityDegPerSec = 0;
  let duplicateHashes = 0;
  let nonMonotonicTimestamps = 0;

  const seenHashes = new Set<string>();

  for (let i = 0; i < frames.length; i++) {
    const curr = frames[i];

    if (curr.frameHash) {
      if (seenHashes.has(curr.frameHash)) {
        duplicateHashes++;
      } else {
        seenHashes.add(curr.frameHash);
      }
    }

    if (i === 0) continue;
    const prev = frames[i - 1];
    const dtSec = (curr.ts - prev.ts) / 1000;

    if (dtSec <= 0) {
      nonMonotonicTimestamps++;
      continue;
    }

    const dyaw = Math.abs(curr.headPose.yaw - prev.headPose.yaw);
    const dpitch = Math.abs(curr.headPose.pitch - prev.headPose.pitch);
    const droll = Math.abs(curr.headPose.roll - prev.headPose.roll);
    const totalDelta = Math.sqrt(dyaw * dyaw + dpitch * dpitch + droll * droll);
    const velocity = totalDelta / dtSec;

    if (velocity > maxAngularVelocityDegPerSec) {
      maxAngularVelocityDegPerSec = velocity;
    }

    // Only flag genuine teleport-like video cuts (fast natural head turns reach ~280 deg/s)
    if (totalDelta > 48 && velocity > 420) {
      suspiciousJumps++;
    }
  }

  return {
    suspiciousJumps,
    maxAngularVelocityDegPerSec,
    duplicateHashes,
    nonMonotonicTimestamps,
  };
}
