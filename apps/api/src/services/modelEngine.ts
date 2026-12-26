import fs from "node:fs";
import path from "node:path";

export interface ServerModelStatus {
  arcfaceLoaded: boolean;
  antispoofLoaded: boolean;
  arcfacePath: string;
  antispoofPath: string;
}

/**
 * Checks for optional ONNX models placed in apps/api/models/.
 * Real onnxruntime-node inference plugs in here once models are added.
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
