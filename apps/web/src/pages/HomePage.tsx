import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  GraduationCap,
  Image as ImageIcon,
  Landmark,
  Lock,
  ScanFace,
  ShieldCheck,
  Waves,
} from "lucide-react";
import type { VerificationResult } from "@kyc/shared";
import type { RoutePath } from "../core/router";
import { OrbCanvas3D } from "../components/OrbCanvas3D";

interface HomePageProps {
  deviceId: string;
  deviceTag: string;
  onNavigate: (to: RoutePath) => void;
}

const STANDARDS = [
  "ISO/IEC 30107-3",
  "SOC 2 READY",
  "GDPR ART. 25",
  "NIST SP 800-63",
  "ZERO-VIDEO PIPELINE",
];

const ENGINES = [
  {
    icon: ScanFace,
    title: "3D Active Liveness",
    weight: "w=0.30",
    layer: "MEDIAPIPE · 478 LANDMARKS",
    desc: "Randomized 4-step challenge orchestration with blink hysteresis, pose matrix math, and hold verification.",
    color: "text-sky-400",
  },
  {
    icon: ShieldCheck,
    title: "Passive Anti-Spoofing",
    weight: "w=0.25",
    layer: "ONNX · MICRO-PARALLAX",
    desc: "Continuous P(real) authenticity scoring combining skin texture entropy, lighting invariance, and depth cues.",
    color: "text-emerald-400",
  },
  {
    icon: Waves,
    title: "2D FFT Spectral Forensics",
    weight: "w=0.20",
    layer: "WEB WORKER · DSP",
    desc: "Off-thread 64×64 Cooley-Tukey FFT detecting OLED/LCD moiré pixel grids, PWM scanlines, and phone bezels.",
    color: "text-sky-400",
  },
  {
    icon: Activity,
    title: "POS rPPG Pulse Analysis",
    weight: "w=0.15",
    layer: "BIOSIGNAL · BPM & SNR",
    desc: "Plane-Orthogonal-to-Skin color projection reads subtle blood-volume pulse waves directly from facial ROIs.",
    color: "text-emerald-400",
  },
  {
    icon: Lock,
    title: "Cryptographic Integrity",
    weight: "w=0.10",
    layer: "SHA-256 · NONCE",
    desc: "Single-use session nonces, motion-physics velocity validation, and 64-bit dHash duplicate replay protection.",
    color: "text-sky-400",
  },
  {
    icon: Cpu,
    title: "Neural Object Guard",
    weight: "NEURAL",
    layer: "EFFICIENTDET · REAL-TIME",
    desc: "Blocks physical smartphones, tablets, laptops, monitors, and printed pages before data is ever saved.",
    color: "text-emerald-400",
  },
];

const SOLUTIONS = [
  {
    icon: Landmark,
    title: "Banking & FinTech Onboarding",
    desc: "Automate high-assurance KYC with zero biometric video storage, reducing manual review overhead and replay fraud.",
    points: ["Instant PASS / REVIEW / REJECT verdicts", "Explainable reason codes for compliance", "Print-ready session decision reports"],
  },
  {
    icon: Building2,
    title: "Digital Assets & Treasury",
    desc: "Enforce real-time biometric step-up verification before approving high-value withdrawals, API key changes, or admin actions.",
    points: ["Single-use nonce replay immunity", "Device-scoped session revocation", "Sub-45ms client inference pipeline"],
  },
  {
    icon: GraduationCap,
    title: "Exam & Workforce Assurance",
    desc: "Guarantee a single live subject is present throughout sensitive certifications, interviews, and remote identity resets.",
    points: ["Continuous multi-face alerting", "Neural mobile device blocker", "Moment-by-moment audit event trail"],
  },
];

const SDK_SNIPPETS = {
  typescript: `import { createSentinexClient } from "@sentinex/sdk";

const client = createSentinexClient({
  endpoint: "https://api.sentinex.internal",
  deviceId,
});

// 1. Issue a single-use, device-bound challenge session
const session = await client.sessions.create({ steps: 4 });

// 2. Stream signed biometric telemetry (zero raw video)
const stream = client.sessions.connect(session.wsUrl);
stream.sendTelemetry(frameMetrics);

// 3. Evaluate fused risk score & explainable verdict
const verdict = await client.sessions.submit(session.sessionId, {
  nonce: session.nonce,
  summary,
  keyframes,
});`,
  curl: `# Issue a new device-bound verification session
curl -X POST http://localhost:4000/sessions \\
  -H "x-device-id: DEV-A8F21C"

# Retrieve device-isolated audit history
curl http://localhost:4000/audit \\
  -H "x-device-id: DEV-A8F21C"`,
  websocket: `// Connect to real-time telemetry channel
const ws = new WebSocket(
  "ws://localhost:4000/sessions/{id}/stream?nonce={nonce}&deviceId={deviceId}"
);

ws.onmessage = (event) => {
  const { type, serverRiskEstimate, flags } = JSON.parse(event.data);
  if (type === "telemetry_ack") {
    console.log("Live risk:", serverRiskEstimate, flags);
  }
};`,
} as const;

type SdkTab = keyof typeof SDK_SNIPPETS;

export function HomePage({ deviceId, deviceTag, onNavigate }: HomePageProps) {
  const [items, setItems] = useState<VerificationResult[]>([]);
  const [sdkTab, setSdkTab] = useState<SdkTab>("typescript");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/audit", { headers: { "x-device-id": deviceId } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: VerificationResult[] } | null) => {
        if (d?.items) setItems(d.items);
      })
      .catch(() => undefined);
  }, [deviceId]);

  const copyCode = () => {
    void navigator.clipboard?.writeText(SDK_SNIPPETS[sdkTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-16">
      {/* Executive Hero */}
      <section className="grid items-center gap-10 pt-2 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Enterprise Identity Verification · Zero-Video Architecture
          </div>

          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight text-[#f4f2ed] sm:text-5xl lg:text-[54px]">
            Trusted biometric verification built for{" "}
            <span className="bg-gradient-to-r from-[#f4f2ed] via-sky-300 to-emerald-300 bg-clip-text text-transparent">
              modern security teams.
            </span>
          </h1>

          <p className="max-w-xl text-[15px] leading-relaxed text-slate-400">
            Sentinex Identity verifies real human presence directly inside the
            browser—combining 478-point 3D face tracking, neural device
            blocking, 2D FFT spectral forensics, and biological pulse detection
            without ever uploading raw video.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={() => onNavigate("/verify")}
              className="inline-flex items-center gap-2 rounded-full bg-[#f4f2ed] px-6 py-3 text-sm font-semibold text-[#07080b] transition hover:bg-white"
            >
              <ScanFace className="h-4 w-4" />
              Launch Live Studio
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onNavigate("/forensics")}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.03] px-5 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08]"
            >
              <ImageIcon className="h-4 w-4 text-sky-400" />
              Open CV Forensics Lab
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Zero raw video stored
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Device-isolated enclaves
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Sub-45ms client pipeline
            </span>
          </div>
        </div>

        {/* Live 3D Instrumentation Panel */}
        <div className="surface-3d overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#0a0c10] px-4 py-2.5 font-mono text-[10px] text-slate-400">
            <span className="uppercase tracking-widest">
              Sentinex Core · Live Telemetry
            </span>
            <span className="text-emerald-400">● 5/5 ARMED</span>
          </div>
          <div className="bg-[#06070a]">
            <OrbCanvas3D height={270} />
          </div>
          <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-t border-white/[0.07] bg-[#0a0c10] font-mono">
            <div className="p-3.5">
              <div className="text-[9px] uppercase text-slate-500">Device</div>
              <div className="mt-1 text-xs font-semibold text-sky-400">{deviceTag}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[9px] uppercase text-slate-500">Mesh</div>
              <div className="mt-1 text-xs font-semibold text-[#f4f2ed]">478 PTS</div>
            </div>
            <div className="p-3.5">
              <div className="text-[9px] uppercase text-slate-500">Sessions</div>
              <div className="mt-1 text-xs font-semibold text-emerald-400">{items.length}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Standards & Compliance Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-y border-white/[0.07] py-5">
        <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
          Security Posture &amp; Standards Alignment
        </span>
        <div className="flex flex-wrap items-center gap-6 font-mono text-[11px] font-medium tracking-wider text-slate-400">
          {STANDARDS.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </section>

      {/* 6-Engine Fusion Architecture */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <span className="font-mono text-[10px] uppercase tracking-widest text-sky-400">
              Multi-Layer Defense Stack
            </span>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#f4f2ed] sm:text-3xl">
              Six independent engines. One explainable verdict.
            </h2>
          </div>
          <button
            onClick={() => onNavigate("/technology")}
            className="font-mono text-xs text-sky-400 transition hover:text-sky-300"
          >
            Open Risk Simulator →
          </button>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {ENGINES.map((e) => {
            const Icon = e.icon;
            return (
              <div key={e.title} className="card-3d rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-white/[0.03]">
                      <Icon className={`h-4 w-4 ${e.color}`} />
                    </div>
                    <h3 className="text-sm font-semibold text-[#f4f2ed]">
                      {e.title}
                    </h3>
                  </div>
                  <span className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                    {e.weight}
                  </span>
                </div>
                <div className="mt-3 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                  {e.layer}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {e.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Industry Solutions */}
      <section className="space-y-6">
        <div className="max-w-xl">
          <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400">
            Enterprise Solutions
          </span>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#f4f2ed] sm:text-3xl">
            Engineered for regulated industries
          </h2>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {SOLUTIONS.map((sol) => {
            const Icon = sol.icon;
            return (
              <div key={sol.title} className="card-3d flex flex-col rounded-2xl p-6">
                <Icon className="h-5 w-5 text-sky-400" />
                <h3 className="mt-4 text-base font-semibold text-[#f4f2ed]">
                  {sol.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {sol.desc}
                </p>
                <ul className="mt-5 space-y-2 border-t border-white/[0.07] pt-4 text-xs text-slate-300">
                  {sol.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* Developer API Section */}
      <section className="surface-3d overflow-hidden rounded-2xl">
        <div className="grid lg:grid-cols-[0.8fr_1.2fr]">
          <div className="flex flex-col justify-between p-7 sm:p-8">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-sky-400">
                <Code2 className="h-3.5 w-3.5" />
                Developer Platform
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-[#f4f2ed]">
                Built for fast integration
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                Clean REST endpoints, low-latency WebSocket telemetry streams,
                strict Zod schemas, and optional PostgreSQL (`pgvector`) + Redis
                persistence out of the box.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                onClick={() => onNavigate("/history")}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.03] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
              >
                View Audit Log ({items.length})
              </button>
            </div>
          </div>

          <div className="border-t border-white/[0.07] bg-[#06070a] lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
              <div className="flex items-center gap-1">
                {(["typescript", "curl", "websocket"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setSdkTab(t)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[10px] uppercase transition ${
                      sdkTab === t
                        ? "bg-white/[0.1] text-[#f4f2ed]"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <button
                onClick={copyCode}
                className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08]"
              >
                {copied ? <><Check className="h-3 w-3 text-emerald-400" /> Copied</> : <><Copy className="h-3 w-3" /> Copy</>}
              </button>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-[11px] leading-relaxed text-slate-300">
              <code>{SDK_SNIPPETS[sdkTab]}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Bottom Executive CTA */}
      <section className="surface-3d flex flex-wrap items-center justify-between gap-6 rounded-2xl p-8">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#f4f2ed] sm:text-2xl">
            Ready to test live biometric verification?
          </h2>
          <p className="text-xs text-slate-400">
            Launch the browser-native studio—no raw video leaves your device.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => onNavigate("/verify")}
            className="inline-flex items-center gap-2 rounded-full bg-[#f4f2ed] px-5 py-2.5 text-xs font-semibold text-[#07080b] transition hover:bg-white"
          >
            Start Verification
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onNavigate("/technology")}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.03] px-5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            Explore Architecture
          </button>
        </div>
      </section>
    </div>
  );
}
