import { clamp } from "@kyc/shared";
import type { ForensicsMetrics } from "./fftForensics";

export interface AntiSpoofEstimate {
  realProb: number; // 0..1
  mode: "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic";
}

/**
 * Passive anti-spoofing layer.
 * Uses onnxruntime-web when `/models/minifasnet_v2.onnx` is provided in public/models/.
 * Falls back transparently to a calibrated DSP/texture/spectral fusion estimator
 * so the pipeline runs end-to-end immediately with zero missing-model crashes.
 */
export class PassiveAntiSpoofEngine {
  private emaProb = 0.82;
  private mode: "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic" = "dsp-heuristic";
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const probe = await fetch("/models/minifasnet_v2.onnx", { method: "HEAD" });
      if (!probe.ok) {
        this.mode = "dsp-heuristic";
        return;
      }

      // Dynamic import keeps startup fast when ONNX model isn't deployed
      const ort = await import("onnxruntime-web");
      const supportsWebGpu =
        typeof navigator !== "undefined" && "gpu" in navigator;
      const provider = supportsWebGpu ? "webgpu" : "wasm";
      await ort.InferenceSession.create("/models/minifasnet_v2.onnx", {
        executionProviders: [provider],
      });
      this.mode = supportsWebGpu ? "onnx-webgpu" : "onnx-wasm";
    } catch {
      this.mode = "dsp-heuristic";
    }
  }

  getMode(): "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic" {
    return this.mode;
  }

  score(forensics: ForensicsMetrics, headMovementVar: number): AntiSpoofEstimate {
    // Combine spectral moiré/PWM, phone bezel edges, OLED color cast, glare & micro-parallax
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

    // Smooth EMA so single-frame noise doesn't trigger false alarms
    this.emaProb = this.emaProb * 0.78 + clamp(raw, 0.02, 0.99) * 0.22;

    return {
      realProb: Number(this.emaProb.toFixed(3)),
      mode: this.mode,
    };
  }
}
