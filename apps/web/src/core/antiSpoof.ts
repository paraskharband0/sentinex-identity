import { clamp } from "@kyc/shared";
import type { ForensicsMetrics } from "./fftForensics";

export interface AntiSpoofEstimate {
  realProb: number; // 0..1
  mode: "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic";
}

interface OrtSessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | ArrayLike<number> }>>;
}

interface OrtModuleLike {
  Tensor: new (type: "float32", data: Float32Array, dims: readonly number[]) => unknown;
  InferenceSession: {
    create(url: string, opts: { executionProviders: string[] }): Promise<OrtSessionLike>;
  };
}

function softmaxReal(logits: Float32Array | ArrayLike<number>): number {
  const len = logits.length;
  if (len === 0) return 0.5;
  if (len === 1) return clamp(1 / (1 + Math.exp(-Number(logits[0]))), 0.01, 0.99);
  // Silent-Face MiniFASNet outputs 3 classes: [spoof_print, real, spoof_replay]
  // Binary anti-spoof models output 2 classes: [spoof, real]
  let maxVal = -Infinity;
  for (let i = 0; i < len; i++) {
    const v = Number(logits[i]);
    if (v > maxVal) maxVal = v;
  }
  const exps: number[] = [];
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const e = Math.exp(Number(logits[i]) - maxVal);
    exps.push(e);
    sum += e;
  }
  const realIdx = len >= 3 ? 1 : 1;
  return clamp(exps[realIdx] / Math.max(1e-6, sum), 0.01, 0.99);
}

/**
 * Passive anti-spoofing layer.
 * - Automatically loads `/models/minifasnet_v2.onnx` via `onnxruntime-web`
 *   (WebGPU first, WASM SIMD fallback) and executes real 80x80 BGR CHW tensor
 *   inference via `runOnnx(imageData)`.
 * - Falls back cleanly to calibrated DSP/spectral forensics when the ONNX
 *   weights file is not yet placed in `apps/web/public/models/`.
 */
export class PassiveAntiSpoofEngine {
  private emaProb = 0.82;
  private mode: "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic" = "dsp-heuristic";
  private initialized = false;
  private ort: OrtModuleLike | null = null;
  private session: OrtSessionLike | null = null;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const probe = await fetch("/models/minifasnet_v2.onnx", { method: "HEAD" });
      if (!probe.ok) {
        this.mode = "dsp-heuristic";
        return;
      }

      const ortMod = (await import("onnxruntime-web")) as unknown as OrtModuleLike;
      const supportsWebGpu =
        typeof navigator !== "undefined" && "gpu" in navigator;
      const provider = supportsWebGpu ? "webgpu" : "wasm";
      const session = await ortMod.InferenceSession.create(
        "/models/minifasnet_v2.onnx",
        { executionProviders: [provider] }
      );
      this.ort = ortMod;
      this.session = session;
      this.mode = supportsWebGpu ? "onnx-webgpu" : "onnx-wasm";
    } catch {
      this.mode = "dsp-heuristic";
      this.ort = null;
      this.session = null;
    }
  }

  getMode(): "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic" {
    return this.mode;
  }

  isNeuralLoaded(): boolean {
    return this.session !== null && this.ort !== null;
  }

  /**
   * Executes real MiniFASNetV2 ONNX inference on an RGBA ImageData crop.
   * Converts to 1x3x80x80 BGR float32 tensor in [0, 255] range.
   */
  async runOnnx(imageData: ImageData): Promise<AntiSpoofEstimate | null> {
    if (!this.session || !this.ort) return null;
    const target = 80;
    const plane = target * target;
    const input = new Float32Array(3 * plane);
    const { width, height, data } = imageData;

    for (let y = 0; y < target; y++) {
      const sy = Math.min(height - 1, Math.floor((y * height) / target));
      for (let x = 0; x < target; x++) {
        const sx = Math.min(width - 1, Math.floor((x * width) / target));
        const p = (sy * width + sx) * 4;
        const idx = y * target + x;
        // BGR channel order expected by Silent-Face MiniFASNetV2
        input[idx] = data[p + 2];
        input[plane + idx] = data[p + 1];
        input[2 * plane + idx] = data[p];
      }
    }

    try {
      const tensor = new this.ort.Tensor("float32", input, [1, 3, target, target]);
      const feedName = this.session.inputNames[0] ?? "input";
      const outMap = await this.session.run({ [feedName]: tensor });
      const outName = this.session.outputNames[0];
      const logits = outMap[outName]?.data;
      if (!logits) return null;
      const realProb = softmaxReal(logits);
      this.emaProb = this.emaProb * 0.65 + realProb * 0.35;
      return {
        realProb: Number(this.emaProb.toFixed(3)),
        mode: this.mode,
      };
    } catch {
      return null;
    }
  }

  score(forensics: ForensicsMetrics, headMovementVar: number): AntiSpoofEstimate {
    const moireTerm = 1 - forensics.moireScore;
    const bezelTerm = 1 - forensics.bezelScore;
    const castTerm = 1 - forensics.colorCastScore;
    const glareTerm = 1 - clamp(forensics.glareRatio * 4.5, 0, 1);
    const textureTerm = clamp(forensics.textureEntropy * 1.15, 0.25, 1);
    const parallaxTerm = clamp(0.6 + headMovementVar * 0.08, 0.6, 1);
    const lightingTerm =
      forensics.brightness >= 45 && forensics.brightness <= 220 ? 1 : 0.65;

    let raw =
      moireTerm * 0.30 +
      bezelTerm * 0.20 +
      castTerm * 0.14 +
      glareTerm * 0.12 +
      textureTerm * 0.10 +
      parallaxTerm * 0.08 +
      lightingTerm * 0.06;

    // Hard penalty ONLY when strong, multiple screen-replay signatures appear together
    if (forensics.bezelScore > 0.62 && forensics.moireScore > 0.55) {
      raw *= 0.45;
    }
    if (forensics.colorCastScore > 0.72 && forensics.glareRatio > 0.14) {
      raw *= 0.55;
    }

    this.emaProb = this.emaProb * 0.78 + clamp(raw, 0.02, 0.99) * 0.22;

    return {
      realProb: Number(this.emaProb.toFixed(3)),
      mode: this.mode,
    };
  }
}
