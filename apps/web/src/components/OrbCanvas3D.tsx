import { useEffect, useRef } from "react";

interface OrbCanvas3DProps {
  className?: string;
  height?: number;
  showStarfield?: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
  part: "head" | "eye" | "lip" | "neck";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function gauss(d: number, sigma: number): number {
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

/**
 * Generates a sculpted 3D parametric human head, facial features, and neck
 * wireframe mesh with clean geodesic triangulation.
 */
function buildFaceMesh(): { points: Vec3[]; edges: [number, number][]; irisIndices: number[] } {
  const points: Vec3[] = [];
  const edges: [number, number][] = [];
  const irisIndices: number[] = [];

  // Structured front-3/4 head + side wrap grid (covers full visible silhouette cleanly)
  const rows = 26;
  const cols = 30;
  const grid: number[][] = [];

  for (let r = 0; r <= rows; r++) {
    const vNorm = r / rows; // 0 = crown, 1 = neck base
    const rowIdx: number[] = [];

    // Vertical Y from -1.08 (top of head) to +1.05 (bottom of neck)
    const y = -1.08 + vNorm * 2.13;

    // Head vs neck profile factor
    const neckBlend = clamp01((vNorm - 0.69) / 0.12);
    const smoothNeck = neckBlend * neckBlend * (3 - 2 * neckBlend);

    // Cranium-to-jaw lateral width (rx)
    let headRx = 0.66;
    if (vNorm < 0.25) {
      const t = vNorm / 0.25;
      headRx = 0.12 + 0.56 * Math.sin(t * Math.PI * 0.5);
    } else if (vNorm < 0.52) {
      const t = (vNorm - 0.25) / 0.27;
      headRx = 0.68 - t * 0.09 + 0.03 * gauss(vNorm - 0.44, 0.06); // cheekbone bulge
    } else if (vNorm < 0.72) {
      const t = (vNorm - 0.52) / 0.20;
      headRx = 0.59 * (1 - 0.64 * Math.pow(t, 1.35)); // tapered jawline to chin
    } else {
      headRx = 0.21;
    }
    const neckRx = 0.29 + Math.max(0, vNorm - 0.8) * 0.42;
    const rxBase = headRx * (1 - smoothNeck) + neckRx * smoothNeck;

    // Base front-back depth (rz)
    let headRz = 0.74;
    if (vNorm < 0.25) {
      const t = vNorm / 0.25;
      headRz = 0.15 + 0.61 * Math.sin(t * Math.PI * 0.5);
    } else if (vNorm < 0.68) {
      const t = (vNorm - 0.25) / 0.43;
      headRz = 0.76 - t * 0.28;
    } else {
      headRz = 0.42;
    }
    const neckRz = 0.30 + Math.max(0, vNorm - 0.82) * 0.18;
    const rzBase = headRz * (1 - smoothNeck) + neckRz * smoothNeck;

    for (let c = 0; c <= cols; c++) {
      // Wrap azimuth from -112 deg to +112 deg so front face is dense and crisp
      const u = (c / cols) * 2 - 1; // -1 .. +1
      const theta = u * 1.98; // radians
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let x = sinT * rxBase;
      let z = cosT * rzBase;

      // Sculpt anterior facial anatomy on the front hemisphere (cosT > 0)
      if (cosT > 0 && vNorm > 0.14 && vNorm < 0.76) {
        const frontMask = Math.pow(cosT, 1.2);
        const absU = Math.abs(u);

        // Forehead brow ridge
        const brow = gauss(vNorm - 0.31, 0.032) * gauss(absU - 0.16, 0.19) * 0.055;

        // Recessed eye sockets (left & right)
        const eyeDist = Math.hypot((absU - 0.21) / 0.095, (vNorm - 0.38) / 0.042);
        const eyeSocket = -0.105 * gauss(eyeDist, 0.9);

        // Upper/lower eyelid ridge
        const eyeLid = 0.025 * gauss(Math.abs(eyeDist - 0.95), 0.22);

        // Nose bridge and projecting nose tip
        const noseBridge = gauss(u, 0.048) * gauss(vNorm - 0.44, 0.075) * 0.115;
        const noseTip = gauss(u, 0.055) * gauss(vNorm - 0.505, 0.032) * 0.165;
        const nostrils = gauss(absU - 0.068, 0.028) * gauss(vNorm - 0.515, 0.022) * 0.042;

        // Cheekbone contour
        const cheek = gauss(absU - 0.31, 0.11) * gauss(vNorm - 0.47, 0.055) * 0.058;

        // Mouth & lips
        const upperLip = gauss(u, 0.13) * gauss(vNorm - 0.578, 0.016) * 0.062;
        const mouthPart = -gauss(u, 0.12) * gauss(vNorm - 0.594, 0.008) * 0.036;
        const lowerLip = gauss(u, 0.12) * gauss(vNorm - 0.612, 0.018) * 0.064;

        // Chin prominence
        const chin = gauss(u, 0.10) * gauss(vNorm - 0.68, 0.04) * 0.075;

        z +=
          (brow + eyeSocket + eyeLid + noseBridge + noseTip + nostrils + cheek + upperLip + mouthPart + lowerLip + chin) *
          frontMask;

        // Slight inward taper along the cheek-to-chin vertical line
        if (vNorm > 0.50) {
          x *= 1 - 0.07 * gauss(absU - 0.52, 0.22);
        }
      }

      // Subtle sculpted ear silhouette on left/right sides
      if (vNorm > 0.36 && vNorm < 0.55) {
        const ear = gauss(Math.abs(u) - 0.54, 0.06) * gauss(vNorm - 0.455, 0.062);
        x += Math.sign(u) * ear * 0.095;
        z -= ear * 0.025;
      }

      // Pull neck cleanly slightly back under the chin
      if (smoothNeck > 0) {
        z -= smoothNeck * 0.16;
      }

      const part: Vec3["part"] =
        smoothNeck > 0.45
          ? "neck"
          : Math.abs(vNorm - 0.594) < 0.03 && Math.abs(u) < 0.16
            ? "lip"
            : Math.abs(vNorm - 0.38) < 0.045 && Math.abs(Math.abs(u) - 0.21) < 0.095
              ? "eye"
              : "head";

      rowIdx.push(points.length);
      points.push({ x, y, z, part });
    }
    grid.push(rowIdx);
  }

  // Geodesic triangulated edges (alternating diagonal for natural wireframe facets)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c];
      const b = grid[r][c + 1];
      const d = grid[r + 1][c];
      const e = grid[r + 1][c + 1];
      edges.push([a, b], [a, d]);
      if ((r + c) % 2 === 0) edges.push([a, e]);
      else edges.push([b, d]);
    }
    edges.push([grid[r][cols], grid[r + 1][cols]]);
  }
  for (let c = 0; c < cols; c++) {
    edges.push([grid[rows][c], grid[rows][c + 1]]);
  }

  // Crisp glowing left & right eye iris contour rings
  for (const side of [-1, 1]) {
    const startIdx = points.length;
    const eyeSegs = 12;
    for (let i = 0; i < eyeSegs; i++) {
      const a = (i / eyeSegs) * Math.PI * 2;
      points.push({
        x: side * 0.245 + Math.cos(a) * 0.088,
        y: -0.275 + Math.sin(a) * 0.036,
        z: 0.57 + Math.cos(a) * 0.008,
        part: "eye",
      });
      edges.push([startIdx + i, startIdx + ((i + 1) % eyeSegs)]);
    }
    irisIndices.push(points.length);
    points.push({ x: side * 0.245, y: -0.275, z: 0.59, part: "eye" });
  }

  return { points, edges, irisIndices };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Real-time 3D Holographic Face Mesh & Biometric HUD Visualizer.
 * Renders a sculpted 3D wireframe human face inside concentric precision HUD rings,
 * a sweeping horizontal cyan LiDAR laser beam, and three live floating telemetry cards
 * (2D FFT spectral ring/waveform, emerald rPPG ECG pulse, and security lock status).
 */
export function OrbCanvas3D({
  className = "",
  height = 280,
}: OrbCanvas3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { points, edges, irisIndices } = buildFaceMesh();
    const totalNodes = points.length;

    let raf = 0;
    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      targetX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.45;
      targetY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.25;
    };
    window.addEventListener("mousemove", onMove);

    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) * 0.001;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 560;
      const h = canvas.clientHeight || height;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const radius = Math.min(w, h) * 0.36;

      // Subtle architectural micro grid + crosshair
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
      ctx.lineWidth = 1;
      const gridStep = 44;
      for (let gx = cx % gridStep; gx < w; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = cy % gridStep; gy < h; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      // Subtle center cross lines
      ctx.strokeStyle = "rgba(56, 189, 248, 0.11)";
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.restore();

      // Atmospheric ice-cyan radial halo behind the head
      const halo = ctx.createRadialGradient(cx, cy - radius * 0.06, radius * 0.08, cx, cy, radius * 1.55);
      halo.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      halo.addColorStop(0.45, "rgba(14, 116, 144, 0.07)");
      halo.addColorStop(1, "rgba(7, 8, 11, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // Concentric rotating HUD rings & degree ticks
      ctx.save();
      ctx.translate(cx, cy);

      // Outer dashed arc ring
      ctx.save();
      ctx.rotate(t * 0.05);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1;
      ctx.setLineDash([radius * 0.45, radius * 0.28]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Solid thin outer circle
      ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.12, 0, Math.PI * 2);
      ctx.stroke();

      // Precision calibrated tick ring
      ctx.save();
      ctx.rotate(-t * 0.04);
      const tickR = radius * 1.03;
      const tickCount = 72;
      for (let i = 0; i < tickCount; i++) {
        const a = (i / tickCount) * Math.PI * 2;
        const major = i % 9 === 0;
        const mid = i % 3 === 0;
        const len = major ? 9 : mid ? 5.5 : 3;
        ctx.strokeStyle = major
          ? "rgba(224, 242, 254, 0.55)"
          : mid
            ? "rgba(56, 189, 248, 0.28)"
            : "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = major ? 1.3 : 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * tickR, Math.sin(a) * tickR);
        ctx.lineTo(Math.cos(a) * (tickR + len), Math.sin(a) * (tickR + len));
        ctx.stroke();
      }
      ctx.restore();

      // Inner crisp cyan telemetry arc
      ctx.save();
      ctx.rotate(t * 0.12);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.96, -0.45, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.96, Math.PI - 0.5, Math.PI + 0.85);
      ctx.stroke();
      ctx.restore();

      ctx.restore();

      // Smooth yaw oscillation + mouse parallax
      mouseX += (targetX - mouseX) * 0.06;
      mouseY += (targetY - mouseY) * 0.06;
      const rotY = -0.32 + Math.sin(t * 0.55) * 0.22 + mouseX;
      const rotX = -0.04 + Math.sin(t * 0.38) * 0.05 + mouseY;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // Horizontal cyan scanning laser sweep across the face
      const scanY = Math.sin(t * 1.15) * 0.72; // model-space Y
      const scanBand = 0.13;

      // Project all 3D face vertices
      const headScale = radius * 0.88;
      const projected = points.map((p) => {
        const x1 = p.x * cosY + p.z * sinY;
        const z1 = -p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;

        const fov = 3.2;
        const persp = fov / (fov - z2);
        const px = cx + x1 * headScale * persp;
        const py = cy + y2 * headScale * persp + radius * 0.04;
        const scanHit = Math.max(0, 1 - Math.abs(p.y - scanY) / scanBand);
        return { px, py, z: z2, persp, scanHit, part: p.part };
      });

      // Draw subtle dark translucent fill silhouette so front face pops
      // Draw geodesic wireframe edges
      for (const [i, j] of edges) {
        const a = projected[i];
        const b = projected[j];
        const avgZ = (a.z + b.z) * 0.5;
        if (avgZ < -0.52) continue;

        const depth = clamp01((avgZ + 0.55) / 1.35);
        const scanBoost = Math.max(a.scanHit, b.scanHit);
        const isEye = a.part === "eye" && b.part === "eye";
        const isNeck = a.part === "neck" || b.part === "neck";

        ctx.beginPath();
        ctx.moveTo(a.px, a.py);
        ctx.lineTo(b.px, b.py);

        if (scanBoost > 0.25) {
          ctx.strokeStyle = `rgba(186, 230, 253, ${(0.28 + scanBoost * 0.65).toFixed(2)})`;
          ctx.lineWidth = 0.75 + scanBoost * 0.75;
        } else if (isEye) {
          ctx.strokeStyle = `rgba(125, 211, 252, ${(0.35 + depth * 0.5).toFixed(2)})`;
          ctx.lineWidth = 0.95;
        } else if (isNeck) {
          ctx.strokeStyle = `rgba(56, 189, 248, ${(0.08 + depth * 0.16).toFixed(2)})`;
          ctx.lineWidth = 0.55;
        } else {
          ctx.strokeStyle = `rgba(125, 211, 252, ${(0.11 + depth * 0.28).toFixed(2)})`;
          ctx.lineWidth = 0.62;
        }
        ctx.stroke();
      }

      // Draw glowing wireframe vertices
      for (let i = 0; i < projected.length; i++) {
        const n = projected[i];
        if (n.z < -0.48) continue;
        const depth = clamp01((n.z + 0.5) / 1.3);
        const r = (0.75 + depth * 0.85 + n.scanHit * 1.45) * n.persp * 0.85;
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, Math.PI * 2);
        if (n.scanHit > 0.35) {
          ctx.fillStyle = `rgba(224, 242, 254, ${(0.55 + n.scanHit * 0.45).toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(125, 211, 252, ${(0.22 + depth * 0.62).toFixed(2)})`;
        }
        ctx.fill();
      }

      // Bright iris center sparks
      for (const idx of irisIndices) {
        const iris = projected[idx];
        const g = ctx.createRadialGradient(iris.px, iris.py, 0.5, iris.px, iris.py, 9);
        g.addColorStop(0, "rgba(224, 242, 254, 0.95)");
        g.addColorStop(0.4, "rgba(56, 189, 248, 0.55)");
        g.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(iris.px, iris.py, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sweeping glowing cyan horizontal laser beam
      const laserPy = cy + scanY * headScale + radius * 0.04;
      const beamHalfW = radius * 1.18;
      const beamGrad = ctx.createLinearGradient(cx - beamHalfW, laserPy, cx + beamHalfW, laserPy);
      beamGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      beamGrad.addColorStop(0.28, "rgba(56, 189, 248, 0.45)");
      beamGrad.addColorStop(0.5, "rgba(224, 242, 254, 0.95)");
      beamGrad.addColorStop(0.72, "rgba(56, 189, 248, 0.45)");
      beamGrad.addColorStop(1, "rgba(56, 189, 248, 0)");

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // Soft vertical laser haze
      const hazeGrad = ctx.createLinearGradient(0, laserPy - 16, 0, laserPy + 16);
      hazeGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      hazeGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.28)");
      hazeGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(cx - beamHalfW, laserPy - 16, beamHalfW * 2, 32);

      // Sharp horizontal core line
      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - beamHalfW, laserPy);
      ctx.lineTo(cx + beamHalfW, laserPy);
      ctx.stroke();

      // Center optical flare
      const flare = ctx.createRadialGradient(cx, laserPy, 1, cx, laserPy, 22);
      flare.addColorStop(0, "rgba(240, 249, 255, 0.9)");
      flare.addColorStop(0.35, "rgba(56, 189, 248, 0.4)");
      flare.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(cx, laserPy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Floating Glassmorphic Micro-HUD Cards (scale cleanly to canvas width)
      const showCards = w >= 260;
      if (showCards) {
        // 1) Top-Right: 2D FFT spectral ring + live waveform
        const cw1 = Math.min(118, w * 0.25);
        const ch1 = 36;
        const c1x = Math.min(w - cw1 - 12, cx + radius * 0.62);
        const c1y = Math.max(12, cy - radius * 0.68);
        ctx.save();
        roundRect(ctx, c1x, c1y, cw1, ch1, 7);
        ctx.fillStyle = "rgba(10, 14, 20, 0.72)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Spectral ring
        const rx = c1x + 18;
        const ry = c1y + ch1 / 2;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
        ctx.beginPath();
        ctx.arc(rx, ry, 10, t * 1.4, t * 1.4 + Math.PI * 1.15);
        ctx.stroke();

        // Animated FFT waveform bars
        const barStartX = c1x + 36;
        const barAreaW = cw1 - 46;
        const bars = 18;
        ctx.strokeStyle = "rgba(226, 232, 240, 0.75)";
        ctx.lineWidth = 1.15;
        for (let i = 0; i < bars; i++) {
          const u = i / (bars - 1);
          const env = Math.sin(u * Math.PI);
          const amp = (0.25 + 0.75 * Math.abs(Math.sin(t * 4.2 + i * 0.75))) * env * 11;
          const bx = barStartX + u * barAreaW;
          ctx.beginPath();
          ctx.moveTo(bx, ry - amp);
          ctx.lineTo(bx, ry + amp);
          ctx.stroke();
        }
        ctx.restore();

        // 2) Middle-Left: Emerald rPPG ECG Pulse Card
        const cw2 = Math.min(104, w * 0.22);
        const ch2 = 34;
        const c2x = Math.max(12, cx - radius * 1.28);
        const c2y = cy + radius * 0.12;
        ctx.save();
        roundRect(ctx, c2x, c2y, cw2, ch2, 7);
        ctx.fillStyle = "rgba(10, 14, 20, 0.72)";
        ctx.fill();
        ctx.strokeStyle = "rgba(52, 211, 153, 0.26)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Animated ECG heartbeat wave
        ctx.beginPath();
        const ecgPad = 10;
        const ecgW = cw2 - ecgPad * 2;
        const ecgMidY = c2y + ch2 / 2 + 1;
        for (let i = 0; i <= 40; i++) {
          const u = i / 40;
          const phase = ((u - t * 0.55) % 1 + 1) % 1;
          let spike = 0;
          if (phase > 0.36 && phase < 0.42) spike = -4 * Math.sin(((phase - 0.36) / 0.06) * Math.PI);
          else if (phase > 0.45 && phase < 0.49) spike = 5;
          else if (phase > 0.49 && phase < 0.54) spike = -11;
          else if (phase > 0.54 && phase < 0.59) spike = 7;
          else if (phase > 0.66 && phase < 0.74) spike = -3.5 * Math.sin(((phase - 0.66) / 0.08) * Math.PI);
          const px = c2x + ecgPad + u * ecgW;
          const py = ecgMidY + spike;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = "rgba(52, 211, 153, 0.92)";
        ctx.lineWidth = 1.45;
        ctx.stroke();
        ctx.restore();

        // 3) Bottom-Right: Minimal Lock & Security Status Card
        const cw3 = 66;
        const ch3 = 30;
        const c3x = Math.min(w - cw3 - 14, cx + radius * 0.66);
        const c3y = Math.min(h - ch3 - 26, cy + radius * 0.58);
        ctx.save();
        roundRect(ctx, c3x, c3y, cw3, ch3, 7);
        ctx.fillStyle = "rgba(10, 14, 20, 0.72)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Padlock vector icon
        const lx = c3x + 15;
        const ly = c3y + 15;
        ctx.strokeStyle = "rgba(226, 232, 240, 0.88)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(lx, ly - 3.5, 3.6, Math.PI, 0);
        ctx.stroke();
        roundRect(ctx, lx - 5.5, ly - 3.2, 11, 8.5, 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(52, 211, 153, 0.95)";
        ctx.beginPath();
        ctx.arc(lx, ly + 1, 1.3, 0, Math.PI * 2);
        ctx.fill();

        // Animated mini status bars
        const bx0 = c3x + 29;
        for (let b = 0; b < 3; b++) {
          const bw = b === 0 ? 24 : b === 1 ? 18 : 22;
          const by = c3y + 9 + b * 6;
          ctx.fillStyle =
            b === 0
              ? `rgba(52, 211, 153, ${(0.55 + 0.35 * Math.sin(t * 2.5)).toFixed(2)})`
              : "rgba(148, 163, 184, 0.42)";
          ctx.fillRect(bx0, by, bw, 2.2);
        }
        ctx.restore();
      }

      // Corner telemetry labels
      ctx.font = "9px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "rgba(163, 163, 163, 0.72)";
      ctx.textAlign = "left";
      ctx.fillText(`SCAN Y ${scanY >= 0 ? "+" : ""}${scanY.toFixed(2)}`, 14, h - 10);
      ctx.textAlign = "right";
      ctx.fillText(`${totalNodes} NODES · ${edges.length} LINKS`, w - 14, h - 10);

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
    };
  }, [height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className={`block w-full ${className}`}
    />
  );
}
