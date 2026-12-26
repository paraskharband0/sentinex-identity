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
}

/**
 * Real-time 3D Autonomous Biometric Point-Cloud & LiDAR Scan Visualizer.
 * Uses a mathematically uniform Fibonacci sphere (220 nodes), dynamic
 * nearest-neighbor neural mesh connections, a sweeping 3D scan plane,
 * and a precision outer telemetry reticle — all smoothly tracking cursor parallax.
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

    // Generate uniform Fibonacci sphere points (zero polar bunching)
    const NODE_COUNT = 190;
    const basePoints: Vec3[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < NODE_COUNT; i++) {
      const y = 1 - (i / (NODE_COUNT - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      basePoints.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
      });
    }

    // Precompute neighbor edges for clean neural wireframe topology
    const edges: [number, number][] = [];
    const maxDistSq = 0.24 * 0.24 * 3.1; // ~0.18
    for (let i = 0; i < NODE_COUNT; i++) {
      for (let j = i + 1; j < NODE_COUNT; j++) {
        const dx = basePoints[i].x - basePoints[j].x;
        const dy = basePoints[i].y - basePoints[j].y;
        const dz = basePoints[i].z - basePoints[j].z;
        if (dx * dx + dy * dy + dz * dz < maxDistSq) {
          edges.push([i, j]);
        }
      }
    }

    let raf = 0;
    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      targetX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.75;
      targetY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.5;
    };
    window.addEventListener("mousemove", onMove);

    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) * 0.001;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 600;
      const h = canvas.clientHeight || height;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle monochrome radial depth vignette
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.34;

      const bgGlow = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.45);
      bgGlow.addColorStop(0, "rgba(56, 189, 248, 0.08)");
      bgGlow.addColorStop(0.55, "rgba(16, 185, 129, 0.025)");
      bgGlow.addColorStop(1, "rgba(6, 7, 10, 0)");
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      mouseX += (targetX - mouseX) * 0.05;
      mouseY += (targetY - mouseY) * 0.05;

      const rotY = t * 0.28 + mouseX;
      const rotX = 0.22 + Math.sin(t * 0.22) * 0.1 + mouseY;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // Outer precision segmented telemetry reticle (never clips)
      const reticleR = radius * 1.24;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * 0.08);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const isMajor = i % 12 === 0;
        const isMid = i % 6 === 0;
        const len = isMajor ? 8 : isMid ? 5 : 2.5;
        ctx.strokeStyle = isMajor
          ? "rgba(244, 242, 237, 0.35)"
          : "rgba(255, 255, 255, 0.09)";
        ctx.lineWidth = isMajor ? 1.4 : 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * reticleR, Math.sin(a) * reticleR);
        ctx.lineTo(Math.cos(a) * (reticleR + len), Math.sin(a) * (reticleR + len));
        ctx.stroke();
      }
      ctx.restore();

      // Sweeping LiDAR scan plane Y position (-0.95 .. +0.95)
      const scanY = Math.sin(t * 1.15) * 0.92;
      const scanBand = 0.16;

      // Project all 3D sphere points
      const projected = basePoints.map((p) => {
        // Subtle autonomous breathing pulse
        const pulse = 1 + Math.sin(t * 1.8 + p.y * 2.5) * 0.015;
        const x0 = p.x * pulse;
        const y0 = p.y * pulse;
        const z0 = p.z * pulse;

        const x1 = x0 * cosY + z0 * sinY;
        const z1 = -x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const fov = 3.4;
        const scale = fov / (fov + z2);
        const scanHit = Math.max(0, 1 - Math.abs(y0 - scanY) / scanBand);

        return {
          px: cx + x1 * radius * scale,
          py: cy + y2 * radius * scale,
          z: z2,
          scale,
          scanHit,
        };
      });

      // Draw fine neural mesh edges (front-hemisphere emphasized)
      ctx.lineWidth = 0.65;
      for (const [i, j] of edges) {
        const a = projected[i];
        const b = projected[j];
        const avgZ = (a.z + b.z) * 0.5;
        if (avgZ > 0.55) continue; // cull deepest rear noise for clean look
        const depthAlpha = Math.max(0.03, (0.65 - avgZ) * 0.16);
        const scanBoost = Math.max(a.scanHit, b.scanHit);
        ctx.beginPath();
        ctx.moveTo(a.px, a.py);
        ctx.lineTo(b.px, b.py);
        if (scanBoost > 0.25) {
          ctx.strokeStyle = `rgba(52, 211, 153, ${(depthAlpha + scanBoost * 0.42).toFixed(2)})`;
        } else {
          ctx.strokeStyle = `rgba(226, 232, 240, ${depthAlpha.toFixed(2)})`;
        }
        ctx.stroke();
      }

      // Draw sweeping horizontal 3D LiDAR ring ellipse
      const ringR = Math.sqrt(Math.max(0.04, 1 - scanY * scanY));
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const x0 = Math.cos(a) * ringR * 1.03;
        const z0 = Math.sin(a) * ringR * 1.03;
        const x1 = x0 * cosY + z0 * sinY;
        const z1 = -x0 * sinY + z0 * cosY;
        const y2 = scanY * cosX - z1 * sinX;
        const z2 = scanY * sinX + z1 * cosX;
        const scale = 3.4 / (3.4 + z2);
        const px = cx + x1 * radius * scale;
        const py = cy + y2 * radius * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = "rgba(52, 211, 153, 0.58)";
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Depth-sorted nodes
      const sorted = [...projected].sort((a, b) => b.z - a.z);
      for (const n of sorted) {
        const front = Math.max(0.08, Math.min(1, (1 - n.z) * 0.58));
        const r = (1.1 + n.scanHit * 1.45) * n.scale;
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, Math.PI * 2);
        if (n.scanHit > 0.35 && n.z < 0.35) {
          ctx.fillStyle = `rgba(52, 211, 153, ${(0.5 + n.scanHit * 0.5).toFixed(2)})`;
        } else if (n.z < -0.55) {
          ctx.fillStyle = `rgba(56, 189, 248, ${(front * 0.92).toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(244, 242, 237, ${(front * 0.65).toFixed(2)})`;
        }
        ctx.fill();
      }

      // Subtle corner telemetry labels
      ctx.font = "9px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "rgba(163, 163, 163, 0.7)";
      ctx.textAlign = "left";
      ctx.fillText(`SCAN Y ${scanY >= 0 ? "+" : ""}${scanY.toFixed(2)}`, 14, h - 12);
      ctx.textAlign = "right";
      ctx.fillText(`${NODE_COUNT} NODES · ${edges.length} LINKS`, w - 14, h - 12);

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
