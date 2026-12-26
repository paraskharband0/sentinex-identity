import { clamp } from "@kyc/shared";

export interface ForensicsMetrics {
  blurScore: number; // Laplacian variance (higher = sharper)
  brightness: number; // Mean luma 0..255
  glareRatio: number; // Fraction of clipped specular pixels 0..1
  moireScore: number; // Combined screen-replay score (FFT + PWM + bezel + color cast) 0..1
  bezelScore: number; // Rectangular phone-bezel edge density 0..1
  colorCastScore: number; // Unnatural cool/OLED backlight shift 0..1
  textureEntropy: number; // Local variance normalized 0..1
  frameHash: string; // Lightweight perceptual hash for replay detection
}

function fft1d(re: Float32Array, im: Float32Array): void {
  const n = re.length;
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
}

/**
 * Computes frequency-domain moiré artifacts (2D FFT on a 64x64 face patch),
 * Laplacian blur variance, specular glare ratio, mean brightness, and a
 * fast 64-bit difference hash (dHash) for replay/duplicate frame detection.
 */
export function analyzeImageForensics(imageData: ImageData): ForensicsMetrics {
  const { width, height, data } = imageData;
  const totalPixels = width * height;

  let lumaSum = 0;
  let glareCount = 0;
  const gray = new Float32Array(totalPixels);

  for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = y;
    lumaSum += y;
    if (y > 246 && Math.max(r, g, b) - Math.min(r, g, b) < 18) {
      glareCount++;
    }
  }

  const brightness = lumaSum / Math.max(1, totalPixels);
  const glareRatio = glareCount / Math.max(1, totalPixels);

  // Laplacian variance (blur metric)
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const lap =
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx - width] +
        gray[idx + width] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }

  const lapMean = lapSum / Math.max(1, lapCount);
  const blurScore = Math.max(0, lapSqSum / Math.max(1, lapCount) - lapMean * lapMean);

  // 64x64 2D FFT for moiré/periodic OLED grid detection
  const N = 64;
  const re = new Float32Array(N * N);
  const im = new Float32Array(N * N);

  for (let y = 0; y < N; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / N));
    const wy = 0.5 * (1 - Math.cos((2 * Math.PI * y) / (N - 1)));
    for (let x = 0; x < N; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / N));
      const wx = 0.5 * (1 - Math.cos((2 * Math.PI * x) / (N - 1)));
      re[y * N + x] = (gray[sy * width + sx] - brightness) * wx * wy;
    }
  }

  const rowRe = new Float32Array(N);
  const rowIm = new Float32Array(N);
  for (let y = 0; y < N; y++) {
    const off = y * N;
    rowRe.set(re.subarray(off, off + N));
    rowIm.set(im.subarray(off, off + N));
    fft1d(rowRe, rowIm);
    re.set(rowRe, off);
    im.set(rowIm, off);
  }

  const colRe = new Float32Array(N);
  const colIm = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      colRe[y] = re[y * N + x];
      colIm[y] = im[y * N + x];
    }
    fft1d(colRe, colIm);
    for (let y = 0; y < N; y++) {
      re[y * N + x] = colRe[y];
      im[y * N + x] = colIm[y];
    }
  }

  // Analyze high-frequency energy band + axial scanline spikes (OLED/LCD + PWM)
  let highMagSum = 0;
  let highMagMax = 0;
  let highCount = 0;
  let axisEnergy = 0;
  let axisCount = 0;
  let diagEnergy = 0;
  let diagCount = 0;

  for (let y = 0; y < N; y++) {
    const fy = y <= N / 2 ? y : N - y;
    for (let x = 0; x < N; x++) {
      const fx = x <= N / 2 ? x : N - x;
      const dist = Math.sqrt(fx * fx + fy * fy);
      if (dist >= 8 && dist <= 30) {
        const mag = Math.hypot(re[y * N + x], im[y * N + x]);
        highMagSum += mag;
        if (mag > highMagMax) highMagMax = mag;
        highCount++;

        if (fx <= 2 || fy <= 2) {
          axisEnergy += mag;
          axisCount++;
        } else {
          diagEnergy += mag;
          diagCount++;
        }
      }
    }
  }

  const highAvg = highMagSum / Math.max(1, highCount);
  const peakRatio = highMagMax / Math.max(1e-3, highAvg);
  // Balanced baseline: real skin sits ~0.0-0.25, screen moiré climbs higher
  const fftPeakScore = clamp((peakRatio - 6.2) / 8.0, 0, 1);

  // Screens align pixel grids & PWM scanlines strongly along horizontal/vertical FFT axes
  const axisAvg = axisEnergy / Math.max(1, axisCount);
  const diagAvg = diagEnergy / Math.max(1, diagCount);
  const axisRatio = axisAvg / Math.max(1e-3, diagAvg);
  const scanlineScore = clamp((axisRatio - 1.65) / 1.4, 0, 1);

  // Phone-bezel / straight rectangular edge detector in outer margin around center face
  let strongHoriz = 0;
  let strongVert = 0;
  let outerCount = 0;
  const xMin = Math.floor(width * 0.12);
  const xMax = Math.floor(width * 0.88);
  const yMin = Math.floor(height * 0.08);
  const yMax = Math.floor(height * 0.92);

  for (let y = yMin; y < yMax; y++) {
    for (let x = xMin; x < xMax; x++) {
      const inOuterRing =
        x < width * 0.27 || x > width * 0.73 || y < height * 0.21 || y > height * 0.81;
      if (!inOuterRing) continue;
      outerCount++;
      const idx = y * width + x;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + width] - gray[idx - width]);
      if (gx > 44 && gx > gy * 2.3) strongVert++;
      if (gy > 44 && gy > gx * 2.3) strongHoriz++;
    }
  }
  const vertDensity = strongVert / Math.max(1, outerCount);
  const horizDensity = strongHoriz / Math.max(1, outerCount);
  // Require both horizontal & vertical edges framing the face (rectangular screen)
  const bothSides = Math.min(vertDensity, horizDensity);
  const bezelScore = clamp((bothSides - 0.004) / 0.024, 0, 1);

  // Color-temperature / blue-light screen emission check on center region
  let rCenter = 0;
  let gCenter = 0;
  let bCenter = 0;
  let cCount = 0;
  let highSatCount = 0;
  const cx0 = Math.floor(width * 0.30);
  const cx1 = Math.floor(width * 0.70);
  const cy0 = Math.floor(height * 0.22);
  const cy1 = Math.floor(height * 0.78);
  for (let y = cy0; y < cy1; y++) {
    for (let x = cx0; x < cx1; x++) {
      const p = (y * width + x) * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      rCenter += r;
      gCenter += g;
      bCenter += b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC > 60 && (maxC - minC) / maxC > 0.58) highSatCount++;
      cCount++;
    }
  }
  const rMean = rCenter / Math.max(1, cCount);
  const bMean = bCenter / Math.max(1, cCount);
  const gMean = gCenter / Math.max(1, cCount);
  const coolShift = clamp(((bMean / Math.max(1, rMean)) - 0.89) / 0.30, 0, 1);
  const greenTint = clamp(((gMean / Math.max(1, rMean)) - 0.98) / 0.25, 0, 1);
  const satAnomaly = clamp((highSatCount / Math.max(1, cCount) - 0.18) / 0.30, 0, 1);
  const colorCastScore = clamp(coolShift * 0.55 + greenTint * 0.2 + satAnomaly * 0.25, 0, 1);

  // Combined replay indicator (keeps backward compatibility with `moireScore`)
  const moireScore = clamp(
    fftPeakScore * 0.30 +
      scanlineScore * 0.28 +
      bezelScore * 0.24 +
      colorCastScore * 0.18,
    0,
    1
  );

  // Normalized texture entropy proxy
  const textureEntropy = clamp(Math.sqrt(blurScore) / 36, 0, 1);

  // Fast 64-bit dHash (9x8 grid)
  let hashHex = "";
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < 8; y++) {
    const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / 8));
    for (let x = 0; x < 8; x++) {
      const sx1 = Math.min(width - 1, Math.floor(((x + 0.25) * width) / 9));
      const sx2 = Math.min(width - 1, Math.floor(((x + 1.25) * width) / 9));
      const bit = gray[sy * width + sx1] > gray[sy * width + sx2] ? 1 : 0;
      nibble = (nibble << 1) | bit;
      bits++;
      if (bits === 4) {
        hashHex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }

  return {
    blurScore: Number(blurScore.toFixed(1)),
    brightness: Number(brightness.toFixed(1)),
    glareRatio: Number(glareRatio.toFixed(4)),
    moireScore: Number(moireScore.toFixed(3)),
    bezelScore: Number(bezelScore.toFixed(3)),
    colorCastScore: Number(colorCastScore.toFixed(3)),
    textureEntropy: Number(textureEntropy.toFixed(3)),
    frameHash: hashHex,
  };
}
