import fs from "node:fs";
import path from "node:path";

export interface ServerModelStatus {
  arcfaceLoaded: boolean;
  antispoofLoaded: boolean;
  arcfacePath: string;
  antispoofPath: string;
}

/**
 * Computes cosine similarity between two equal-length embedding vectors
 * (e.g., 512-d ArcFace embeddings stored in pgvector).
 */
export function computeCosineSimilarity(
  a: ArrayLike<number>,
  b: ArrayLike<number>
): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = Number(a[i]);
    const vb = Number(b[i]);
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 1e-8 ? dot / denom : 0;
}

/**
 * Checks for optional ONNX models placed in apps/api/models/.
 * - arcface_r50.onnx   (512-d Face-to-ID identity matching)
 * - minifasnet_v2.onnx (Server-side passive anti-spoofing re-check)
 */
export function inspectServerModels(): ServerModelStatus {
  const modelsDir = path.resolve(process.cwd(), "models");
  const arcfacePath = path.join(modelsDir, "arcface_r50.onnx");
  const antispoofPath = path.join(modelsDir, "minifasnet_v2.onnx");

  return {
    arcfaceLoaded: fs.existsSync(arcfacePath),
    antispoofLoaded: fs.existsSync(antispoofPath),
    arcfacePath,
    antispoofPath,
  };
}

export interface FaceMatchResult {
  matched: boolean | null;
  similarityScore: number | null; // 0..100
  engine: "arcface-onnx" | "awaiting-model";
  threshold: number;
  message: string;
}

/**
 * Evaluates Face-to-ID match status.
 * When `arcface_r50.onnx` is placed in `apps/api/models/` alongside `onnxruntime-node`,
 * plug the extracted 512-d embeddings into `computeCosineSimilarity`.
 */
export function evaluateFaceMatchStatus(
  status: ServerModelStatus,
  referenceEmbedding?: number[],
  liveEmbedding?: number[]
): FaceMatchResult {
  const threshold = 0.42; // Standard ArcFace cosine threshold

  if (referenceEmbedding && liveEmbedding) {
    const sim = computeCosineSimilarity(referenceEmbedding, liveEmbedding);
    return {
      matched: sim >= threshold,
      similarityScore: Math.round(Math.max(0, Math.min(1, (sim + 1) / 2)) * 100),
      engine: "arcface-onnx",
      threshold,
      message: sim >= threshold ? "IDENTITY_MATCH" : "FACE_MATCH_MISMATCH",
    };
  }

  if (!status.arcfaceLoaded) {
    return {
      matched: null,
      similarityScore: null,
      engine: "awaiting-model",
      threshold,
      message:
        "Place arcface_r50.onnx in apps/api/models/ to enable 512-d neural Face-to-ID matching.",
    };
  }

  return {
    matched: null,
    similarityScore: null,
    engine: "arcface-onnx",
    threshold,
    message: "arcface_r50.onnx detected and ready for embedding comparison.",
  };
}
