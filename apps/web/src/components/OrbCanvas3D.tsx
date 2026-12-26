import { useEffect, useRef } from "react";

interface OrbCanvas3DProps {
  className?: string;
  height?: number;
  showStarfield?: boolean;
}

/**
 * High-Precision Interactive Holographic Face HUD Visualizer.
 * Layers real-time 60 FPS Web-Canvas telemetry animations over the sculpted
 * holographic wireframe face artwork:
 * - Cursor-tracking 3D perspective tilt & seamless radial obsidian fade mask
 * - Rotating concentric cyan degree ticks & sweeping telemetry arcs
 * - Additive horizontal LiDAR laser scan beam with optical flare
 * - Subtle pulsing FFT / ECG / lock highlights & floating biometric particles
 */
export function OrbCanvas3D({
  className = "",
  height = 280,
}: OrbCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Seeded ambient micro particles
    const particles = Array.from({ length: 28 }, (_, i) => ({
      angle: (i / 28) * Math.PI * 2 + (i % 5) * 0.21,
      dist: 0.42 + ((i * 37) % 100) / 145,
      speed: 0.06 + ((i * 19) % 10) * 0.012,
      size: 0.8 + ((i * 13) % 5) * 0.28,
      emerald: i % 6 === 0,
    }));

    let raf = 0;
    let mx = 0;
    let my = 0;
    let tx = 0;
    let ty = 0;

    const onMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      ty = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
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

      mx += (tx - mx) * 0.055;
      my += (ty - my) * 0.055;

      // Apply smooth subtle 3D parallax tilt to the holographic artwork
      if (imgRef.current) {
        const rx = -my * 5.5 + Math.sin(t * 0.45) * 1.4;
        const ry = mx * 7.5 + Math.cos(t * 0.35) * 1.8;
        const floatY = Math.sin(t * 0.9) * 3;
        imgRef.current.style.transform = `perspective(900px) translate3d(0, ${floatY.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(1.04)`;
      }

      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = Math.min(w, h) * 0.43;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // 1) Rotating outer cyan precision telemetry arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.14);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.97, -0.5, 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.97, Math.PI - 0.55, Math.PI + 0.38);
      ctx.stroke();
      ctx.restore();

      // 2) Counter-rotating ultra-fine tick ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * 0.07);
      const tickCount = 60;
      for (let i = 0; i < tickCount; i++) {
        if (i % 5 !== 0) continue;
        const a = (i / tickCount) * Math.PI * 2;
        const len = i % 15 === 0 ? 7 : 4;
        ctx.strokeStyle = i % 15 === 0 ? "rgba(186, 230, 253, 0.55)" : "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = i % 15 === 0 ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 1.01, Math.sin(a) * r * 1.01);
        ctx.lineTo(Math.cos(a) * (r * 1.01 + len), Math.sin(a) * (r * 1.01 + len));
        ctx.stroke();
      }
      ctx.restore();

      // 3) Sweeping horizontal additive cyan LiDAR scan beam
      const scanNorm = Math.sin(t * 1.05); // -1 .. +1
      const scanY = cy + scanNorm * r * 0.68;
      const beamHalfW = r * 1.06;

      const beamGrad = ctx.createLinearGradient(cx - beamHalfW, scanY, cx + beamHalfW, scanY);
      beamGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      beamGrad.addColorStop(0.28, "rgba(56, 189, 248, 0.38)");
      beamGrad.addColorStop(0.5, "rgba(224, 242, 254, 0.92)");
      beamGrad.addColorStop(0.72, "rgba(56, 189, 248, 0.38)");
      beamGrad.addColorStop(1, "rgba(56, 189, 248, 0)");

      const hazeGrad = ctx.createLinearGradient(0, scanY - 14, 0, scanY + 14);
      hazeGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      hazeGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.24)");
      hazeGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(cx - beamHalfW, scanY - 14, beamHalfW * 2, 28);

      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(cx - beamHalfW, scanY);
      ctx.lineTo(cx + beamHalfW, scanY);
      ctx.stroke();

      // Optical flare at beam center
      const flare = ctx.createRadialGradient(cx, scanY, 0.5, cx, scanY, 18);
      flare.addColorStop(0, "rgba(240, 249, 255, 0.85)");
      flare.addColorStop(0.4, "rgba(56, 189, 248, 0.34)");
      flare.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(cx, scanY, 18, 0, Math.PI * 2);
      ctx.fill();

      // 4) Soft orbital telemetry particles
      for (const p of particles) {
        const a = p.angle + t * p.speed;
        const px = cx + Math.cos(a) * r * p.dist;
        const py = cy + Math.sin(a) * r * p.dist;
        const alpha = 0.22 + 0.25 * Math.sin(t * 2 + p.angle * 3);
        ctx.fillStyle = p.emerald
          ? `rgba(52, 211, 153, ${alpha.toFixed(2)})`
          : `rgba(125, 211, 252, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5) Subtle emerald pulse glow syncing with the rPPG HUD card (lower-left)
      const pulse = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.1)), 6);
      if (pulse > 0.05) {
        const ecgX = cx - r * 0.68;
        const ecgY = cy + r * 0.38;
        const pg = ctx.createRadialGradient(ecgX, ecgY, 1, ecgX, ecgY, r * 0.32);
        pg.addColorStop(0, `rgba(52, 211, 153, ${(pulse * 0.26).toFixed(2)})`);
        pg.addColorStop(1, "rgba(52, 211, 153, 0)");
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(ecgX, ecgY, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Corner monospace telemetry
      ctx.font = "9px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "rgba(163, 163, 163, 0.72)";
      ctx.textAlign = "left";
      ctx.fillText(`SCAN Y ${scanNorm >= 0 ? "+" : ""}${scanNorm.toFixed(2)}`, 14, h - 10);
      ctx.textAlign = "right";
      ctx.fillText("478 MESH · 60 FPS", w - 14, h - 10);

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
    };
  }, [height]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`relative w-full overflow-hidden bg-[#07080b] ${className}`}
    >
      {/* Seamless masked futuristic holographic face artwork */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <img
          ref={imgRef}
          src="/face-hud.jpg"
          alt="Sentinex Identity 3D Holographic Face Mesh"
          className="h-full max-h-full w-auto max-w-none select-none object-contain transition-transform duration-75 ease-out will-change-transform"
          style={{
            WebkitMaskImage:
              "radial-gradient(ellipse 46% 48% at 52% 50%, black 60%, transparent 96%)",
            maskImage:
              "radial-gradient(ellipse 46% 48% at 52% 50%, black 60%, transparent 96%)",
          }}
        />
      </div>

      {/* Subtle obsidian edge vignette to blend completely into card */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at center, transparent 42%, rgba(7,8,11,0.55) 78%, rgba(7,8,11,0.96) 100%)",
        }}
      />

      {/* Live 60 FPS HUD animation overlay */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none relative z-10 block h-full w-full"
      />
    </div>
  );
}
