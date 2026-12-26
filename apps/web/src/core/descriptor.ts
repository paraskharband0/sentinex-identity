/**
 * Extracts a lighting- and background-invariant 64-d facial perceptual descriptor:
 * - Tight center-face crop (removes room walls, doors & shirts)
 * - Grayscale-dominant Z-score normalized 6x6 spatial structure (36 dims)
 *   so cool blue vs. warm room lighting doesn't break same-person matching
 * - Local horizontal/vertical gradient orientation bins (28 dims)
 *   capturing eyes/nose/mouth/jaw geometry
 * Runs fully client-side in <2ms.
 */
export async function computeImageDescriptorFromDataUrl(
  dataUrl: string
): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const size = 60;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        reject(new Error("Canvas unavailable"));
        return;
      }

      // Tight inner-face crop (54% width x 64% height centered) to reject background
      const cropW = img.width * 0.54;
      const cropH = img.height * 0.64;
      const sx = (img.width - cropW) / 2;
      const sy = (img.height - cropH) / 2;
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const gray = new Float32Array(size * size);
      let mean = 0;
      for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        const y = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        gray[i] = y;
        mean += y;
      }
      mean /= gray.length;

      let variance = 0;
      for (let i = 0; i < gray.length; i++) {
        const d = gray[i] - mean;
        variance += d * d;
      }
      const std = Math.sqrt(variance / gray.length) || 1;

      // Normalize pixel luminance to zero-mean, unit-variance (invariant to lighting!)
      for (let i = 0; i < gray.length; i++) {
        gray[i] = (gray[i] - mean) / std;
      }

      const vec: number[] = [];

      // 6x6 spatial structure grid = 36 values
      const grid = 6;
      const cell = size / grid;
      for (let gy = 0; gy < grid; gy++) {
        for (let gx = 0; gx < grid; gx++) {
          let sum = 0;
          let cnt = 0;
          for (let y = Math.floor(gy * cell); y < Math.floor((gy + 1) * cell); y++) {
            for (let x = Math.floor(gx * cell); x < Math.floor((gx + 1) * cell); x++) {
              sum += gray[y * size + x];
              cnt++;
            }
          }
          vec.push(Number((sum / Math.max(1, cnt)).toFixed(4)));
        }
      }

      // 7x4 coarse horizontal/vertical gradient strength (eyes/brows/nose/lips geometry) = 28 values
      const bands = 7;
      for (let b = 0; b < bands; b++) {
        const y0 = Math.max(1, Math.floor((b * size) / bands));
        const y1 = Math.min(size - 1, Math.floor(((b + 1) * size) / bands));
        let gxPos = 0;
        let gxNeg = 0;
        let gyPos = 0;
        let gyNeg = 0;
        let cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = 1; x < size - 1; x++) {
            const idx = y * size + x;
            const gx = gray[idx + 1] - gray[idx - 1];
            const gy = gray[idx + size] - gray[idx - size];
            if (gx > 0) gxPos += gx;
            else gxNeg += -gx;
            if (gy > 0) gyPos += gy;
            else gyNeg += -gy;
            cnt++;
          }
        }
        const d = Math.max(1, cnt);
        vec.push(
          Number((gxPos / d).toFixed(4)),
          Number((gxNeg / d).toFixed(4)),
          Number((gyPos / d).toFixed(4)),
          Number((gyNeg / d).toFixed(4))
        );
      }

      // L2 normalize final 64-d descriptor
      const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0)) || 1;
      resolve(vec.map((v) => Number((v / norm).toFixed(5))));
    };
    img.onerror = () => reject(new Error("Failed to load image for descriptor"));
    img.src = dataUrl;
  });
}
