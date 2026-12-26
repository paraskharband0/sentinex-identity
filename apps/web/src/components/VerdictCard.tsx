import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Lock,
  Printer,
  ShieldCheck,
} from "lucide-react";
import type { KeyframeSubmission, VerificationResult } from "@kyc/shared";

interface VerdictCardProps {
  result: VerificationResult;
  keyframes: KeyframeSubmission[];
  deviceTag: string;
  onRestart: () => void;
}

function SignalBar({ label, score }: { label: string; score: number }) {
  const barColor =
    score >= 70
      ? "bg-gradient-to-r from-emerald-500 to-teal-400"
      : score >= 45
      ? "bg-gradient-to-r from-amber-500 to-yellow-400"
      : "bg-gradient-to-r from-rose-600 to-rose-400";
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="font-medium text-slate-300">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-white">
          {score}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

export function VerdictCard({
  result,
  keyframes,
  deviceTag,
  onRestart,
}: VerdictCardProps) {
  const isPass = result.verdict === "PASS";
  const isReview = result.verdict === "REVIEW";

  const bannerRing = isPass
    ? "border-emerald-500/40 from-emerald-950/40"
    : isReview
    ? "border-amber-500/40 from-amber-950/40"
    : "border-rose-500/40 from-rose-950/40";

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-gradient-to-b to-[#080d18] shadow-2xl ${bannerRing}`}
    >
      {/* Executive Decision Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/90 px-6 py-5">
        <div className="flex items-center gap-3.5">
          {isPass ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
          ) : isReview ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-7 w-7" />
            </div>
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
              <XCircle className="h-7 w-7" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-slate-400">
              <span>Decision Report</span>
              <span>·</span>
              <span>{deviceTag}</span>
            </div>
            <h3
              className={`text-2xl font-extrabold tracking-tight ${
                isPass
                  ? "text-emerald-400"
                  : isReview
                  ? "text-amber-400"
                  : "text-rose-400"
              }`}
            >
              {result.verdict === "PASS"
                ? "IDENTITY VERIFIED"
                : result.verdict === "REVIEW"
                ? "MANUAL REVIEW"
                : "VERIFICATION REJECTED"}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-6 font-mono">
          <div className="text-right">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">
              Risk Score
            </div>
            <div className="text-2xl font-bold tabular-nums text-white">
              {result.riskScore}
              <span className="text-xs font-normal text-slate-500">/100</span>
            </div>
          </div>
          <div className="h-9 w-px bg-slate-800" />
          <div className="text-right">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">
              Confidence
            </div>
            <div className="text-2xl font-bold tabular-nums text-cyan-400">
              {result.confidence}%
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-6">
        {/* Signal Breakdown */}
        <div className="grid gap-3 sm:grid-cols-2">
          <SignalBar
            label="Active Liveness (4 Challenges)"
            score={result.signals.activeLivenessScore}
          />
          <SignalBar
            label="Passive Anti-Spoofing"
            score={result.signals.passiveAntiSpoofScore}
          />
          <SignalBar
            label="2D FFT & Surface Forensics"
            score={result.signals.fftForensicsScore}
          />
          <SignalBar
            label="rPPG Biological Pulse"
            score={result.signals.rppgBiologicalScore}
          />
          <SignalBar
            label="Session Integrity & Anti-Replay"
            score={result.signals.integrityScore}
          />
        </div>

        {/* Sealed Keyframe Gallery */}
        {keyframes.length > 0 && (
          <div className="border-t border-slate-800/80 pt-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <Lock className="h-3 w-3 text-cyan-400" />
                Sealed Challenge Keyframes (Local Device Preview)
              </span>
              <span className="font-mono text-[9px] text-slate-500">
                SHA-256 INTEGRITY
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {keyframes.map((kf, idx) => (
                <div
                  key={`${kf.sha256}-${idx}`}
                  className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
                >
                  <img
                    src={kf.dataUrl}
                    alt={kf.stepType}
                    className="aspect-[4/3] w-full -scale-x-100 object-cover"
                  />
                  <div className="border-t border-slate-800/80 p-2 font-mono text-[9px]">
                    <div className="truncate font-semibold text-slate-200">
                      {kf.stepType.replace(/_/g, " ")}
                    </div>
                    <div className="truncate text-slate-500">
                      #{kf.sha256.slice(0, 12)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reason Codes + Compliance Seal */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {result.reasonCodes.map((code) => (
              <span
                key={code}
                className="rounded-md border border-slate-700/90 bg-slate-900 px-2.5 py-1 font-mono text-[10px] font-medium text-slate-300"
              >
                {code}
              </span>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-950/70 px-3 py-1 font-mono text-[9px] uppercase tracking-wider text-slate-400">
            <ShieldCheck className="h-3 w-3 text-cyan-400" />
            ISO/IEC 30107-3 Aligned
          </span>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-[11px] text-slate-400">
          <span className="font-mono text-[10px]">
            Ref: {result.sessionId.slice(0, 12)}… · Store:{" "}
            {result.serverEngine.storage.toUpperCase()}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              onClick={onRestart}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Session
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
