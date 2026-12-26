import type { HeadPose } from "@kyc/shared";

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Extracts yaw, pitch, roll (in degrees) from MediaPipe's column-major 4x4
 * facialTransformationMatrixes array.
 */
export function extractHeadPoseFromMatrix(matrix: Float32Array | number[]): HeadPose {
  // Column-major 4x4 rotation block:
  // m00=0, m10=1, m20=2, m01=4, m11=5, m21=6, m02=8, m12=9, m22=10
  const m00 = matrix[0];
  const m10 = matrix[1];
  const m20 = matrix[2];
  const m21 = matrix[6];
  const m22 = matrix[10];

  const sy = Math.sqrt(m00 * m00 + m10 * m10);
  const singular = sy < 1e-6;

  let pitch: number;
  let yaw: number;
  let roll: number;

  if (!singular) {
    pitch = Math.atan2(m21, m22) * RAD_TO_DEG;
    yaw = Math.atan2(-m20, sy) * RAD_TO_DEG;
    roll = Math.atan2(m10, m00) * RAD_TO_DEG;
  } else {
    pitch = Math.atan2(-matrix[9], matrix[5]) * RAD_TO_DEG;
    yaw = Math.atan2(-m20, sy) * RAD_TO_DEG;
    roll = 0;
  }

  return {
    // Negate yaw so mirrored webcam matches user's own left (-yaw) and right (+yaw)
    yaw: Number((-yaw).toFixed(2)),
    pitch: Number(pitch.toFixed(2)),
    roll: Number(roll.toFixed(2)),
  };
}
