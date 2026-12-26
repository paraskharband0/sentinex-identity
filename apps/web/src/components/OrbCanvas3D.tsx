import { useEffect, useRef } from "react";
import {
  CANONICAL_FACE_EDGES,
  CANONICAL_FACE_TRIANGLES,
  CANONICAL_FACE_VERTICES,
} from "../core/canonicalFaceMesh";

interface OrbCanvas3DProps {
  className?: string;
  height?: number;
  showStarfield?: boolean;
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
 * Real-time 60 FPS 3D Holographic Face Engine.
 * Renders Google MediaPipe's official canonical 468-vertex, 898-triangle 3D human face
 * with depth-sorted translucent holographic facets, normal-lit wireframe edges,
 * glowing nodes, a sweeping cyan LiDAR scan plane, rotating concentric HUD rings,
 * and three live floating telemetry cards (FFT ring, emerald rPPG ECG, lock status).
 */
export function OrbCanvas3D({
  className = "",
  height = 300,
}: OrbCanvas3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const verts = CANONICAL_FACE_VERTICES;
    const edges = CANONICAL_FACE_EDGES;
    const tris = CANONICAL_FACE_TRIANGLES;

    let raf = 0;
    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.65;
      ty = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.35;
    };
    window.addEventListener("mousemove", onMove);

    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) * 0.001;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 580;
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

      // 1) Subtle architectural micro grid + crosshair
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
      ctx.lineWidth = 1;
      const step = 42;
      for (let gx = cx % step; gx < w; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = cy % step; gy < h; gy += step) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(56, 189, 248, 0.10)";
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.restore();

      // 2) Atmospheric radial depth glow behind face
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 1.65);
      halo.addColorStop(0, "rgba(56, 189, 248, 0.16)");
      halo.addColorStop(0.45, "rgba(14, 116, 144, 0.07)");
      halo.addColorStop(1, "rgba(7, 8, 11, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // 3) Rotating concentric HUD reticle rings
      ctx.save();
      ctx.translate(cx, cy);

      ctx.save();
      ctx.rotate(t * 0.06);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = 1;
      ctx.setLineDash([radius * 0.42, radius * 0.26]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.13, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(-t * 0.045);
      const tickR = radius * 1.04;
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const major = i % 9 === 0;
        const mid = i % 3 === 0;
        const len = major ? 8 : mid ? 5 : 2.6;
        ctx.strokeStyle = major
          ? "rgba(224, 242, 254, 0.56)"
          : mid
            ? "rgba(56, 189, 248, 0.28)"
            : "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = major ? 1.25 : 0.75;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * tickR, Math.sin(a) * tickR);
        ctx.lineTo(Math.cos(a) * (tickR + len), Math.sin(a) * (tickR + len));
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.rotate(t * 0.14);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.44)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.97, -0.42, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.97, Math.PI - 0.55, Math.PI + 0.62);
      ctx.stroke();
      ctx.restore();

      ctx.restore();

      // 4) Smooth 3D head pose rotation + cursor parallax
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const rotY = Math.sin(t * 0.55) * 0.42 + mx;
      const rotX = -0.04 + Math.sin(t * 0.35) * 0.08 + my;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // Sweeping horizontal LiDAR scan plane (model Y: -0.92 .. +0.92)
      const scanY = Math.sin(t * 1.15) * 0.88;
      const scanBand = 0.15;

      // Project all 468 real 3D human face vertices
      const faceScale = radius * 0.92;
      const proj = verts.map(([x0, y0, z0]) => {
        const x1 = x0 * cosY + z0 * sinY;
        const z1 = -x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const fov = 3.2;
        const persp = fov / (fov - z2);
        const px = cx + x1 * faceScale * persp;
        const py = cy + y2 * faceScale * persp;
        const scanHit = Math.max(0, 1 - Math.abs(y0 - scanY) / scanBand);
        return { x: x1, y: y2, z: z2, px, py, persp, scanHit };
      });

      // 5) Depth-sorted translucent holographic face triangles (solid glass look!)
      const triOrder = tris.map((tri) => {
        const a = proj[tri[0]];
        const b = proj[tri[1]];
        const c = proj[tri[2]];
        const avgZ = (a.z + b.z + c.z) / 3;
        return { tri, avgZ };
      });
      triOrder.sort((p, q) => p.avgZ - q.avgZ);

      for (const { tri } of triOrder) {
        const a = proj[tri[0]];
        const b = proj[tri[1]];
        const c = proj[tri[2]];

        // Surface normal in view space for crisp rim + directional lighting
        const ux = b.x - a.x;
        const uy = b.y - a.y;
        const uz = b.z - a.z;
        const vx = c.x - a.x;
        const vy = c.y - a.y;
        const vz = c.z - a.z;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        const nzz = nz / len;
        if (nzz < -0.1) continue; // cull back-facing triangles

        const light = Math.max(0, (nx / len) * -0.35 + (ny / len) * -0.45 + nzz * 0.82);
        const rim = Math.pow(1 - Math.max(0, nzz), 2.4);
        const scanBoost = Math.max(a.scanHit, b.scanHit, c.scanHit);

        ctx.beginPath();
        ctx.moveTo(a.px, a.py);
        ctx.lineTo(b.px, b.py);
        ctx.lineTo(c.px, c.py);
        ctx.closePath();

        const alpha = 0.04 + light * 0.09 + rim * 0.14 + scanBoost * 0.16;
        ctx.fillStyle =
          scanBoost > 0.35
            ? `rgba(125, 211, 252, ${Math.min(0.42, alpha).toFixed(3)})`
            : `rgba(14, 116, 144, ${Math.min(0.32, alpha).toFixed(3)})`;
        ctx.fill();
      }

      // 6) Crisp triangulated holographic wireframe edges
      for (const [i, j] of edges) {
        const a = proj[i];
        const b = proj[j];
        const avgZ = (a.z + b.z) * 0.5;
        if (avgZ < -0.42) continue;

        const depth = Math.max(0, Math.min(1, (avgZ + 0.45) / 1.15));
        const scanBoost = Math.max(a.scanHit, b.scanHit);

        ctx.beginPath();
        ctx.moveTo(a.px, a.py);
        ctx.lineTo(b.px, b.py);
        if (scanBoost > 0.25) {
          ctx.strokeStyle = `rgba(224, 242, 254, ${(0.28 + scanBoost * 0.65).toFixed(2)})`;
          ctx.lineWidth = 0.7 + scanBoost * 0.75;
        } else {
          ctx.strokeStyle = `rgba(125, 211, 252, ${(0.12 + depth * 0.34).toFixed(2)})`;
          ctx.lineWidth = 0.58;
        }
        ctx.stroke();
      }

      // 7) Luminous facial landmark nodes
      for (let i = 0; i < proj.length; i++) {
        const n = proj[i];
        if (n.z < -0.35) continue;
        const depth = Math.max(0, Math.min(1, (n.z + 0.38) / 1.1));
        const r = (0.7 + depth * 0.75 + n.scanHit * 1.45) * n.persp * 0.8;
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, Math.PI * 2);
        ctx.fillStyle =
          n.scanHit > 0.35
            ? `rgba(240, 249, 255, ${(0.6 + n.scanHit * 0.4).toFixed(2)})`
            : `rgba(186, 230, 253, ${(0.28 + depth * 0.58).toFixed(2)})`;
        ctx.fill();
      }

      // 8) Additive sweeping cyan LiDAR scan laser beam
      const laserPy = cy + scanY * faceScale;
      const beamHalfW = radius * 1.18;
      const beamGrad = ctx.createLinearGradient(cx - beamHalfW, laserPy, cx + beamHalfW, laserPy);
      beamGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      beamGrad.addColorStop(0.28, "rgba(56, 189, 248, 0.42)");
      beamGrad.addColorStop(0.5, "rgba(224, 242, 254, 0.96)");
      beamGrad.addColorStop(0.72, "rgba(56, 189, 248, 0.42)");
      beamGrad.addColorStop(1, "rgba(56, 189, 248, 0)");

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const haze = ctx.createLinearGradient(0, laserPy - 15, 0, laserPy + 15);
      haze.addColorStop(0, "rgba(56, 189, 248, 0)");
      haze.addColorStop(0.5, "rgba(56, 189, 248, 0.25)");
      haze.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = haze;
      ctx.fillRect(cx - beamHalfW, laserPy - 15, beamHalfW * 2, 30);

      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      ctx.moveTo(cx - beamHalfW, laserPy);
      ctx.lineTo(cx + beamHalfW, laserPy);
      ctx.stroke();

      const flare = ctx.createRadialGradient(cx, laserPy, 0.5, cx, laserPy, 20);
      flare.addColorStop(0, "rgba(240, 249, 255, 0.92)");
      flare.addColorStop(0.35, "rgba(56, 189, 248, 0.4)");
      flare.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(cx, laserPy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 9) Three live floating glassmorphic micro-HUD cards
      if (w >= 260) {
        // Top-Right: 2D FFT spectral ring + live waveform
        const cw1 = Math.min(116, w * 0.24);
        const ch1 = 36;
        const c1x = Math.min(w - cw1 - 12, cx + radius * 0.64);
        const c1y = Math.max(12, cy - radius * 0.72);
        ctx.save();
        roundRect(ctx, c1x, c1y, cw1, ch1, 7);
        ctx.fillStyle = "rgba(9, 13, 20, 0.76)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.26)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const rx = c1x + 18;
        const ry = c1y + ch1 / 2;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 9.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(125, 211, 252, 0.9)";
        ctx.beginPath();
        ctx.arc(rx, ry, 9.5, t * 1.5, t * 1.5 + Math.PI * 1.15);
        ctx.stroke();

        const bx0 = c1x + 35;
        const bw0 = cw1 - 45;
        ctx.strokeStyle = "rgba(226, 232, 240, 0.78)";
        ctx.lineWidth = 1.15;
        for (let i = 0; i < 16; i++) {
          const u = i / 15;
          const amp = (0.2 + 0.8 * Math.abs(Math.sin(t * 4.5 + i * 0.8))) * Math.sin(u * Math.PI) * 10.5;
          const bx = bx0 + u * bw0;
          ctx.beginPath();
          ctx.moveTo(bx, ry - amp);
          ctx.lineTo(bx, ry + amp);
          ctx.stroke();
        }
        ctx.restore();

        // Middle-Left: Live emerald rPPG ECG pulse
        const cw2 = Math.min(104, w * 0.22);
        const ch2 = 34;
        const c2x = Math.max(12, cx - radius * 1.32);
        const c2y = cy + radius * 0.14;
        ctx.save();
        roundRect(ctx, c2x, c2y, cw2, ch2, 7);
        ctx.fillStyle = "rgba(9, 13, 20, 0.76)";
        ctx.fill();
        ctx.strokeStyle = "rgba(52, 211, 153, 0.28)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.beginPath();
        const pad = 10;
        const ew = cw2 - pad * 2;
        const emy = c2y + ch2 / 2 + 1;
        for (let i = 0; i <= 40; i++) {
          const u = i / 40;
          const ph = ((u - t * 0.58) % 1 + 1) % 1;
          let sp = 0;
          if (ph > 0.36 && ph < 0.42) sp = -3.8 * Math.sin(((ph - 0.36) / 0.06) * Math.PI);
          else if (ph > 0.45 && ph < 0.49) sp = 4.5;
          else if (ph > 0.49 && ph < 0.54) sp = -10.5;
          else if (ph > 0.54 && ph < 0.59) sp = 6.5;
          else if (ph > 0.66 && ph < 0.74) sp = -3.2 * Math.sin(((ph - 0.66) / 0.08) * Math.PI);
          const px = c2x + pad + u * ew;
          if (i === 0) ctx.moveTo(px, emy + sp);
          else ctx.lineTo(px, emy + sp);
        }
        ctx.strokeStyle = "rgba(52, 211, 153, 0.95)";
        ctx.lineWidth = 1.45;
        ctx.stroke();
        ctx.restore();

        // Bottom-Right: Minimal Lock & Security Status Bars
        const cw3 = 66;
        const ch3 = 30;
        const c3x = Math.min(w - cw3 - 14, cx + radius * 0.66);
        const c3y = Math.min(h - ch3 - 26, cy + radius * 0.56);
        ctx.save();
        roundRect(ctx, c3x, c3y, cw3, ch3, 7);
        ctx.fillStyle = "rgba(9, 13, 20, 0.76)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.26)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const lx = c3x + 15;
        const ly = c3y + 15;
        ctx.strokeStyle = "rgba(226, 232, 240, 0.88)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(lx, ly - 3.5, 3.5, Math.PI, 0);
        ctx.stroke();
        roundRect(ctx, lx - 5.2, ly - 3.2, 10.4, 8.2, 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(52, 211, 153, 0.95)";
        ctx.beginPath();
        ctx.arc(lx, ly + 0.9, 1.3, 0, Math.PI * 2);
        ctx.fill();

        const sx0 = c3x + 29;
        for (let b = 0; b < 3; b++) {
          ctx.fillStyle =
            b === 0
              ? `rgba(52, 211, 153, ${(0.55 + 0.35 * Math.sin(t * 2.6)).toFixed(2)})`
              : "rgba(148, 163, 184, 0.44)";
          ctx.fillRect(sx0, c3y + 9 + b * 6, b === 0 ? 24 : b === 1 ? 18 : 22, 2.2);
        }
        ctx.restore();
      }

      // Corner monospace telemetry
      ctx.font = "9px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "rgba(163, 163, 163, 0.72)";
      ctx.textAlign = "left";
      ctx.fillText(`SCAN Y ${scanY >= 0 ? "+" : ""}${scanY.toFixed(2)}`, 14, h - 10);
      ctx.textAlign = "right";
      ctx.fillText(`${verts.length} VERTS · ${tris.length} TRIS`, w - 14, h - 10);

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
