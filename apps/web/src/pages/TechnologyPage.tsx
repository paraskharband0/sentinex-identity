import { useState } from "react";
import { ArrowRight, CheckCircle2, Cpu, ShieldAlert, Sliders } from "lucide-react";
import { RISK_WEIGHTS, clamp } from "@kyc/shared";
import type { RoutePath } from "../core/router";

interface TechnologyPageProps {
  deviceTag: string;
  apiOnline: boolean;
  storage: string;
  onNavigate: (to: RoutePath) => void;
}

const PIPELINE = [
  { step: "01", title: "Device Nonce", desc: "Fastify issues a single-use cryptographic nonce and 4 randomized challenges bound to your device." },
  { step: "02", title: "3D Face Mesh", desc: "Extracts 478 3D landmarks, head pose matrix, and facial blendshapes in real time." },
  { step: "03", title: "FFT Forensics", desc: "Off-thread 64×64 2D FFT detects screen pixel grids, bezel edges, glare, and dHash replay." },
  { step: "04", title: "POS rPPG Pulse", desc: "Reads subtle forehead/cheek RGB traces to verify a consistent biological pulse peak." },
  { step: "05", title: "Risk Engine", desc: "Weighted fusion computes a 0–100 risk score, reason codes, and PASS / REVIEW / REJECT verdict." },
];

export function TechnologyPage({
  deviceTag,
  apiOnline,
  storage,
  onNavigate,
}: TechnologyPageProps) {
  const [active, setActive] = useState(100);
  const [passive, setPassive] = useState(84);
  const [fft, setFft] = useState(88);
  const [rppg, setRppg] = useState(76);
  const [integrity, setIntegrity] = useState(95);

  const weightedTrust =
    active * RISK_WEIGHTS.activeLiveness +
    passive * RISK_WEIGHTS.passiveAntiSpoof +
    fft * RISK_WEIGHTS.fftForensics +
    rppg * RISK_WEIGHTS.rppgBiological +
    integrity * RISK_WEIGHTS.integrity;

  const riskScore = Math.round(clamp(100 - weightedTrust, 0, 100));
  const verdict = riskScore >= 48 ? "REJECT" : riskScore >= 26 ? "REVIEW" : "PASS";
  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-sky-400">
            System Architecture · RISK_WEIGHTS
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#f4f2ed]">
            Architecture &amp; Risk Simulator
          </h1>
        </div>
        <button
          onClick={() => onNavigate("/verify")}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
        >
          Launch Studio
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 5-Layer Pipeline */}
      <section className="grid gap-3 md:grid-cols-5">
        {PIPELINE.map((item) => (
          <div key={item.step} className="card-3d rounded-xl p-4">
            <div className="font-mono text-[10px] font-semibold text-sky-400">
              LAYER {item.step}
            </div>
            <h3 className="mt-1.5 text-sm font-semibold text-[#f4f2ed]">{item.title}</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* Interactive Risk Score Simulator */}
      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="surface-3d rounded-2xl p-6">
          <div className="mb-3 flex items-center gap-2">
            <Sliders className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-[#f4f2ed]">
              Interactive Risk Engine Simulator
            </h2>
          </div>
          <p className="mb-5 text-xs text-slate-400">
            Adjust each layer&apos;s trust score to see how the exact backend formula decides between{" "}
            <strong className="text-emerald-400">PASS</strong>,{" "}
            <strong className="text-sky-400">REVIEW</strong>, and{" "}
            <strong className="text-rose-400">REJECT</strong>.
          </p>

          <div className="space-y-4">
            {[
              { label: "Active Liveness (w=0.30)", val: active, set: setActive },
              { label: "Passive Anti-Spoof (w=0.25)", val: passive, set: setPassive },
              { label: "2D FFT Forensics (w=0.20)", val: fft, set: setFft },
              { label: "rPPG Pulse Signal (w=0.15)", val: rppg, set: setRppg },
              { label: "Integrity & Anti-Replay (w=0.10)", val: integrity, set: setIntegrity },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-mono text-[11px] text-slate-300">{row.label}</span>
                  <span className="font-mono font-semibold text-sky-400">{row.val}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={row.val}
                  onChange={(e) => row.set(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-[#f4f2ed]"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="surface-3d rounded-2xl p-6 text-center">
            <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
              Simulated Verdict
            </div>
            <div
              className={`mt-2 flex items-center justify-center gap-2 text-3xl font-bold ${
                verdict === "PASS" ? "text-emerald-400" : verdict === "REVIEW" ? "text-sky-400" : "text-rose-400"
              }`}
            >
              {verdict === "PASS" ? <CheckCircle2 className="h-8 w-8" /> : <ShieldAlert className="h-8 w-8" />}
              {verdict}
            </div>
            <div className="mt-2 font-mono text-sm text-slate-400">
              Risk Score: <span className="text-xl font-bold text-[#f4f2ed]">{riskScore}</span>/100
            </div>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-all ${
                  verdict === "PASS" ? "bg-emerald-400" : verdict === "REVIEW" ? "bg-sky-400" : "bg-rose-500"
                }`}
                style={{ width: `${riskScore}%` }}
              />
            </div>
          </div>

          <div className="surface-3d rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
                Device Diagnostics
              </h3>
            </div>
            <div className="space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between"><span className="text-slate-500">Device Tag</span><span className="text-sky-400">{deviceTag}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">API Status</span><span className={apiOnline ? "text-emerald-400" : "text-slate-400"}>{apiOnline ? "ONLINE" : "OFFLINE"}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Storage Mode</span><span className="text-[#f4f2ed]">{storage}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">WebGPU Support</span><span className="text-[#f4f2ed]">{hasWebGpu ? "AVAILABLE" : "WASM FALLBACK"}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Web Worker FFT</span><span className="text-emerald-400">SUPPORTED</span></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
