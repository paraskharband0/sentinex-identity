import { clamp } from "@kyc/shared";

export interface RppgSample {
  ts: number;
  r: number;
  g: number;
  b: number;
}

export interface RppgResult {
  bpm: number;
  snr: number;
  confidence: number; // 0..1
  waveform: number[]; // normalized recent pulse signal for plotting
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fftMagnitude(signal: number[]): Float32Array {
  const n = nextPow2(signal.length);
  const re = new Float32Array(n);
  const im = new Float32Array(n);

  for (let i = 0; i < signal.length; i++) {
    re[i] = signal[i];
  }

  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }

  const mags = new Float32Array(n >> 1);
  for (let i = 0; i < mags.length; i++) {
    mags[i] = Math.hypot(re[i], im[i]);
  }
  return mags;
}

/**
 * Implements the Plane-Orthogonal-to-Skin (POS) remote photoplethysmography
 * algorithm (Wang et al., 2017) on sliding RGB skin-ROI samples.
 */
export class PosRppgEstimator {
  private samples: RppgSample[] = [];
  private readonly maxWindowMs = 10000;

  push(sample: RppgSample): void {
    this.samples.push(sample);
    const cutoff = sample.ts - this.maxWindowMs;
    while (this.samples.length > 0 && this.samples[0].ts < cutoff) {
      this.samples.shift();
    }
  }

  reset(): void {
    this.samples = [];
  }

  estimate(): RppgResult {
    const n = this.samples.length;
    if (n < 45) {
      return {
        bpm: 0,
        snr: 0,
        confidence: clamp(n / 120, 0, 0.35),
        waveform: [],
      };
    }

    const durationSec = (this.samples[n - 1].ts - this.samples[0].ts) / 1000;
    if (durationSec < 2.2) {
      return { bpm: 0, snr: 0, confidence: 0.25, waveform: [] };
    }

    const fs = (n - 1) / durationSec;

    // Temporal normalization per channel
    let rMean = 0;
    let gMean = 0;
    let bMean = 0;
    for (const s of this.samples) {
      rMean += s.r;
      gMean += s.g;
      bMean += s.b;
    }
    rMean /= n;
    gMean /= n;
    bMean /= n;

    const s1 = new Float32Array(n);
    const s2 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const rn = this.samples[i].r / Math.max(1e-3, rMean) - 1;
      const gn = this.samples[i].g / Math.max(1e-3, gMean) - 1;
      const bn = this.samples[i].b / Math.max(1e-3, bMean) - 1;
      s1[i] = gn - bn;
      s2[i] = gn + bn - 2 * rn;
    }

    const mean1 = s1.reduce((a, b) => a + b, 0) / n;
    const mean2 = s2.reduce((a, b) => a + b, 0) / n;
    const std1 = Math.sqrt(
      s1.reduce((a, b) => a + (b - mean1) * (b - mean1), 0) / n
    );
    const std2 = Math.sqrt(
      s2.reduce((a, b) => a + (b - mean2) * (b - mean2), 0) / n
    );

    const alpha = std1 / Math.max(1e-6, std2);
    const rawH = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      rawH[i] = s1[i] - mean1 + alpha * (s2[i] - mean2);
    }

    // Simple moving-average detrend + Hamming window
    const windowH = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const start = Math.max(0, i - 3);
      const end = Math.min(n - 1, i + 3);
      let avg = 0;
      for (let k = start; k <= end; k++) avg += rawH[k];
      avg /= end - start + 1;
      const hamming = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
      windowH[i] = avg * hamming;
    }

    const mags = fftMagnitude(windowH);
    const fftSize = mags.length * 2;
    const minFreq = 0.7; // 42 BPM
    const maxFreq = 3.5; // 210 BPM

    let peakMag = 0;
    let peakBin = 0;
    let bandEnergy = 0;
    let bandCount = 0;

    for (let k = 1; k < mags.length; k++) {
      const freq = (k * fs) / fftSize;
      if (freq >= minFreq && freq <= maxFreq) {
        bandEnergy += mags[k];
        bandCount++;
        if (mags[k] > peakMag) {
          peakMag = mags[k];
          peakBin = k;
        }
      }
    }

    const peakFreq = (peakBin * fs) / fftSize;
    const bpm = peakFreq * 60;
    const noiseAvg = (bandEnergy - peakMag) / Math.max(1, bandCount - 1);
    const snr = noiseAvg > 1e-6 ? peakMag / noiseAvg : 0;

    const confidence = clamp((durationSec - 2) / 5.5, 0.2, 1);

    // Normalized waveform tail (last 90 samples)
    const tail = rawH.slice(-90);
    const tailStd = Math.sqrt(
      tail.reduce((a, b) => a + b * b, 0) / Math.max(1, tail.length)
    );
    const waveform = tail.map((v) =>
      Number(clamp(v / Math.max(1e-5, tailStd * 2.5), -1, 1).toFixed(3))
    );

    return {
      bpm: Number(clamp(bpm, 0, 240).toFixed(1)),
      snr: Number(clamp(snr, 0, 20).toFixed(2)),
      confidence: Number(confidence.toFixed(2)),
      waveform,
    };
  }
}
