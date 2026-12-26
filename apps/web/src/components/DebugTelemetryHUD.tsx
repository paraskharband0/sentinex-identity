import { Activity, Cpu, Eye, ShieldAlert, ShieldCheck, Waves } from "lucide-react";
import { Sparkline } from "./Sparkline";

export interface LiveMetrics {
  fps: number;
  faceCount: number;
  yaw: number;
  pitch: number;
  roll: number;
  blink: number;
  smile: number;
  blurScore: number;
  brightness: number;
  glareRatio: number;
  moireScore: number;
  passiveRealProb: number;
  passiveMode: "onnx-webgpu" | "onnx-wasm" | "dsp-heuristic";
  rppgBpm: number;
  rppgSnr: number;
  rppgConfidence: number;
  rppgWaveform: number[];
  serverRiskEstimate: number | null;
  serverFlags: string[];
  wsConnected: boolean;
}

interface DebugTelemetryHUDProps {
  metrics: LiveMetrics;
  moireHistory: number[];
  spoofHistory: number[];
}

function MetricRow({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  const color =
    tone === "good"
      ? "text-emerald-400"
      : tone === "warn"
      ? "text-amber-300"
      : tone === "bad"
      ? "text-rose-400"
      : "text-[#f4f2ed]";
  return (
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-neutral-400">{label}</span>
      <span className={`font-mono font-semibold tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

export function DebugTelemetryHUD({
  metrics,
  moireHistory,
  spoofHistory,
}: DebugTelemetryHUDProps) {
  const realTone =
    metrics.passiveRealProb >= 0.72
      ? "good"
      : metrics.passiveRealProb >= 0.52
      ? "warn"
      : "bad";
  const moireTone =
    metrics.moireScore <= 0.30
      ? "good"
      : metrics.moireScore <= 0.45
      ? "warn"
      : "bad";
  const snrTone =
    metrics.rppgConfidence < 0.3
      ? "neutral"
      : metrics.rppgSnr >= 2.5
      ? "good"
      : "warn";

  return (
    <aside className="flex flex-col divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0e13]">
      {/* Header */}
      <div className="flex items-center justify-between bg-[#090a0e] px-4 py-3">
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-sky-400" />
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#f4f2ed]">
            Biometric Telemetry
          </h2>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span
            className={`inline-flex h-1.5 w-1.5 rounded-full ${
              metrics.wsConnected ? "bg-emerald-400" : "bg-neutral-600"
            }`}
          />
          <span className="tabular-nums text-neutral-400">{metrics.fps} FPS</span>
        </div>
      </div>

      {/* Passive Anti-Spoof */}
      <div className="space-y-2 p-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#f4f2ed]">
            {metrics.passiveRealProb >= 0.55 ? (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            )}
            Passive Anti-Spoof
          </span>
          <span className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] uppercase text-neutral-300">
            {metrics.passiveMode}
          </span>
        </div>
        <MetricRow
          label="Authenticity P(real)"
          value={`${(metrics.passiveRealProb * 100).toFixed(1)}%`}
          tone={realTone}
        />
        <Sparkline data={spoofHistory} color="#34d399" min={0} max={1} height={32} />
      </div>

      {/* 2D FFT Forensics */}
      <div className="space-y-2 p-4">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#f4f2ed]">
          <Waves className="h-3.5 w-3.5 text-sky-400" />
          Spectral &amp; Surface Forensics
        </span>
        <MetricRow
          label="Moiré / Screen Index"
          value={`${(metrics.moireScore * 100).toFixed(0)}%`}
          tone={moireTone}
        />
        <MetricRow
          label="Specular Glare"
          value={`${(metrics.glareRatio * 100).toFixed(1)}%`}
          tone={metrics.glareRatio > 0.14 ? "warn" : "good"}
        />
        <MetricRow
          label="Laplacian Sharpness"
          value={`${metrics.blurScore.toFixed(0)}`}
          tone={metrics.blurScore > 25 ? "good" : "warn"}
        />
        <Sparkline data={moireHistory} color="#38bdf8" min={0} max={1} height={28} />
      </div>

      {/* rPPG Pulse */}
      <div className="space-y-2 p-4">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#f4f2ed]">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          Biological Pulse (rPPG POS)
        </span>
        <MetricRow
          label="Heart Rate Est."
          value={metrics.rppgBpm > 0 ? `${metrics.rppgBpm.toFixed(0)} BPM` : "Acquiring…"}
          tone={snrTone}
        />
        <MetricRow
          label="Spectral SNR"
          value={`${metrics.rppgSnr.toFixed(2)}×`}
          tone={snrTone}
        />
        <Sparkline data={metrics.rppgWaveform} color="#f4f2ed" min={-1} max={1} height={32} />
      </div>

      {/* Pose & Blendshapes */}
      <div className="space-y-1.5 p-4">
        <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#f4f2ed]">
          <Eye className="h-3.5 w-3.5 text-sky-400" />
          3D Kinematics &amp; Expressions
        </span>
        <MetricRow
          label="Yaw / Pitch / Roll"
          value={`${metrics.yaw.toFixed(0)}° / ${metrics.pitch.toFixed(0)}° / ${metrics.roll.toFixed(0)}°`}
        />
        <MetricRow
          label="Blink / Smile"
          value={`${(metrics.blink * 100).toFixed(0)}% / ${(metrics.smile * 100).toFixed(0)}%`}
        />
        <MetricRow
          label="Subjects / Luminance"
          value={`${metrics.faceCount} / ${metrics.brightness.toFixed(0)}`}
          tone={metrics.faceCount === 1 ? "good" : "warn"}
        />
      </div>

      {/* Server Risk Estimate */}
      <div className="bg-[#090a0e] p-4">
        <MetricRow
          label="Server Risk Estimate"
          value={
            metrics.serverRiskEstimate !== null
              ? `${metrics.serverRiskEstimate} / 100`
              : "Awaiting stream"
          }
          tone={
            metrics.serverRiskEstimate === null
              ? "neutral"
              : metrics.serverRiskEstimate < 28
              ? "good"
              : metrics.serverRiskEstimate < 50
              ? "warn"
              : "bad"
          }
        />
        {metrics.serverFlags.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {metrics.serverFlags.map((flag) => (
              <span
                key={flag}
                className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-amber-300"
              >
                {flag}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
