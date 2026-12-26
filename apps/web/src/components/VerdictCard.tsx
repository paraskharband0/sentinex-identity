import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Lock,
  Printer,
  ShieldCheck,
  Info,
} from "lucide-react";
import type {
  KeyframeSubmission,
  ReasonCode,
  VerificationResult,
} from "@kyc/shared";

interface ReasonDetail {
  title: string;
  explanation: string;
  fix: string;
}

const REASON_DETAILS: Record<ReasonCode, ReasonDetail> = {
  PASS_VERIFIED: {
    title: "All Liveness & Integrity Checks Passed",
    explanation:
      "Every active challenge, anti-spoofing, spectral forensics, and session-integrity check cleared normal human thresholds.",
    fix: "No action needed — your identity session is verified.",
  },
  CHALLENGE_INCOMPLETE: {
    title: "Incomplete Active Challenges",
    explanation:
      "Not all 4 randomized head-pose or facial-expression challenges were completed within the session.",
    fix: "Follow each on-camera cue (Turn Left, Turn Right, Look Up, Blink Twice, Smile, or Open Mouth) until the bar reaches 100%.",
  },
  SUSPICIOUS_MOTION_PHYSICS: {
    title: "Abrupt Motion / Possible Video Cut",
    explanation:
      "Detected sudden teleport-like jumps in head angle inconsistent with smooth natural human movement.",
    fix: "Move smoothly at a steady pace and keep a single continuous webcam feed.",
  },
  DUPLICATE_FRAME_REPLAY: {
    title: "Repeated / Frozen Frames Detected",
    explanation:
      "Too many identical keyframes or frozen video hashes were received, which often indicates a static image, looped video, or virtual camera.",
    fix: "Disable any virtual camera, ensure your webcam isn't freezing, and make natural micro-movements during the check.",
  },
  LOW_PASSIVE_ANTISPOOF: {
    title: "Low Authenticity Score",
    explanation:
      "The passive anti-spoofing engine scored your skin texture, parallax, or lighting below the real-human confidence threshold.",
    fix: "Remove any glasses glare or secondary screen, face a soft front light source, and keep the camera steady.",
  },
  MOIRE_SCREEN_DETECTED: {
    title: "Screen / Phone Replay Signature",
    explanation:
      "Frequency-domain (2D FFT), scanline, or rectangular bezel analysis detected patterns typical of a phone screen, tablet, or monitor replay.",
    fix: "Remove any secondary screen or phone from view and present your live face directly to the webcam.",
  },
  HIGH_SPECULAR_GLARE: {
    title: "Excessive Glare or Reflections",
    explanation:
      "Bright clipped reflections across the face region reduced surface verification accuracy (common with glass screens or harsh overhead lights).",
    fix: "Tilt away from direct lights or windows and avoid reflective surfaces in front of the face.",
  },
  LOW_RPPG_PULSE_SNR: {
    title: "Weak Biological Pulse Signal",
    explanation:
      "Could not detect a clear blood-volume pulse wave from forehead/cheek skin tones (low signal-to-noise ratio).",
    fix: "Increase front lighting on your face and stay still briefly so the camera can read natural skin color variation.",
  },
  INSUFFICIENT_TELEMETRY: {
    title: "Insufficient Telemetry Frames",
    explanation:
      "Too few frames were captured during the session to evaluate motion and anti-spoofing reliably.",
    fix: "Keep your camera active for the full 4-step challenge sequence.",
  },
  SESSION_EXPIRED_OR_REUSED: {
    title: "Session Expired or Already Used",
    explanation:
      "The single-use cryptographic session nonce expired or was already submitted.",
    fix: "Start a fresh verification session to receive a new nonce.",
  },
  LOW_IMAGE_QUALITY: {
    title: "Blurry or Low-Resolution Feed",
    explanation:
      "Laplacian sharpness variance fell below the minimum clarity needed for reliable landmark and surface forensics.",
    fix: "Clean your camera lens, move slightly closer, and avoid rapid shaking.",
  },
  FACE_MATCH_MISMATCH: {
    title: "Face-to-ID Similarity Mismatch",
    explanation:
      "The live facial embedding did not meet the ArcFace cosine similarity threshold against the reference ID.",
    fix: "Ensure the same person who owns the reference ID is clearly visible and evenly lit.",
  },
};

interface VerdictCardProps {
  result: VerificationResult;
  keyframes: KeyframeSubmission[];
  deviceTag: string;
  onRestart: () => void;
}

function SignalBar({ label, score }: { label: string; score: number }) {
  const barColor =
    score >= 70
      ? "bg-emerald-400"
      : score >= 45
      ? "bg-amber-400"
      : "bg-rose-500";
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#06070a] p-3">
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="font-medium text-neutral-300">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-[#f4f2ed]">
          {score}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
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

  const bannerBorder = isPass
    ? "border-emerald-500/35"
    : isReview
    ? "border-amber-500/35"
    : "border-rose-500/40";

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-[#0c0e13] shadow-2xl ${bannerBorder}`}
    >
      {/* Executive Decision Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] bg-[#090a0e] px-6 py-5">
        <div className="flex items-center gap-3.5">
          {isPass ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
          ) : isReview ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/10 text-amber-300">
              <AlertTriangle className="h-7 w-7" />
            </div>
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-400">
              <XCircle className="h-7 w-7" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-neutral-400">
              <span>Decision Report</span>
              <span>·</span>
              <span>{deviceTag}</span>
            </div>
            <h3
              className={`text-2xl font-bold tracking-tight ${
                isPass
                  ? "text-emerald-400"
                  : isReview
                  ? "text-amber-300"
                  : "text-rose-400"
              }`}
            >
              {isPass
                ? "IDENTITY VERIFIED"
                : isReview
                ? "MANUAL REVIEW REQUIRED"
                : "VERIFICATION REJECTED"}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-6 font-mono">
          <div className="text-right">
            <div className="text-[9px] uppercase tracking-wider text-neutral-500">
              Risk Score
            </div>
            <div className="text-2xl font-bold tabular-nums text-[#f4f2ed]">
              {result.riskScore}
              <span className="text-xs font-normal text-neutral-500">/100</span>
            </div>
          </div>
          <div className="h-9 w-px bg-white/[0.08]" />
          <div className="text-right">
            <div className="text-[9px] uppercase tracking-wider text-neutral-500">
              Confidence
            </div>
            <div className="text-2xl font-bold tabular-nums text-sky-400">
              {result.confidence}%
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-6">
        {/* Side-by-Side Enrolled Biodata vs Live Capture Comparison */}
        {result.profileMatch && (
          <div className="rounded-2xl border border-white/[0.1] bg-[#06070a] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-sky-400">
                  Side-by-Side Identity Comparison
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#f4f2ed]">
                  {result.profileMatch.enrolledName}{" "}
                  <span className="font-mono text-[10px] font-normal text-neutral-400">
                    ({result.profileMatch.idNumber})
                  </span>
                </div>
              </div>
              <span
                className={`rounded-full border px-3 py-1 font-mono text-[10px] font-semibold ${
                  result.profileMatch.matched
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                }`}
              >
                {result.profileMatch.similarityScore}% ·{" "}
                {result.profileMatch.matched ? "MATCH" : "MISMATCH"}
              </span>
            </div>

            <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
              <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0c0e13]">
                <img
                  src={result.profileMatch.referencePhotoDataUrl}
                  alt="Enrolled Reference"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="border-t border-white/[0.06] px-2.5 py-1.5 font-mono text-[9px] uppercase text-neutral-400">
                  Enrolled Biodata Photo (Server)
                </div>
              </div>

              <div className="flex flex-col items-center justify-center px-2 py-1 text-center font-mono">
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    result.profileMatch.matched ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {result.profileMatch.similarityScore}%
                </div>
                <div className="text-[9px] uppercase tracking-wider text-neutral-500">
                  Cosine Similarity
                </div>
                <div className="mt-1 rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[8px] uppercase text-neutral-400">
                  {result.profileMatch.engine}
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0c0e13]">
                <img
                  src={result.profileMatch.livePhotoDataUrl}
                  alt="Live Studio Capture"
                  className="aspect-[4/3] w-full -scale-x-100 object-cover"
                />
                <div className="border-t border-white/[0.06] px-2.5 py-1.5 font-mono text-[9px] uppercase text-neutral-400">
                  Live Studio Capture
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Plain-English Rejection / Review Explanation Panel */}
        <div
          className={`rounded-xl border p-4 ${
            isPass
              ? "border-emerald-500/25 bg-emerald-500/[0.05]"
              : isReview
              ? "border-amber-500/30 bg-amber-500/[0.05]"
              : "border-rose-500/30 bg-rose-500/[0.06]"
          }`}
        >
          <div className="mb-2.5 flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#f4f2ed]">
            <Info
              className={`h-3.5 w-3.5 ${
                isPass
                  ? "text-emerald-400"
                  : isReview
                  ? "text-amber-300"
                  : "text-rose-400"
              }`}
            />
            {isPass
              ? "Verification Summary"
              : isReview
              ? "Why This Session Was Flagged for Review"
              : "Why This Verification Was Rejected"}
          </div>

          <div className="space-y-3">
            {result.reasonCodes.map((code) => {
              const info = REASON_DETAILS[code] ?? {
                title: code.replace(/_/g, " "),
                explanation: "This verification signal triggered a risk policy rule.",
                fix: "Retry in good lighting with a live webcam feed.",
              };
              return (
                <div
                  key={code}
                  className="rounded-lg border border-white/[0.07] bg-[#06070a]/90 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f4f2ed]">
                      {info.title}
                    </span>
                    <span className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-neutral-300">
                      {code}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                    {info.explanation}
                  </p>
                  {!isPass && (
                    <p className="mt-1.5 font-mono text-[10px] text-sky-300">
                      How to fix: {info.fix}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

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
          <div className="border-t border-white/[0.07] pt-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                <Lock className="h-3 w-3 text-sky-400" />
                Sealed Challenge Keyframes (Local Device Preview)
              </span>
              <span className="font-mono text-[9px] text-neutral-500">
                SHA-256 INTEGRITY
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {keyframes.map((kf, idx) => (
                <div
                  key={`${kf.sha256}-${idx}`}
                  className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#06070a]"
                >
                  <img
                    src={kf.dataUrl}
                    alt={kf.stepType}
                    className="aspect-[4/3] w-full -scale-x-100 object-cover"
                  />
                  <div className="border-t border-white/[0.06] p-2 font-mono text-[9px]">
                    <div className="truncate font-semibold text-[#f4f2ed]">
                      {kf.stepType.replace(/_/g, " ")}
                    </div>
                    <div className="truncate text-neutral-500">
                      #{kf.sha256.slice(0, 12)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Compliance Seal & Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4 text-[11px] text-neutral-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[10px]">
              Ref: {result.sessionId.slice(0, 12)}… · Store:{" "}
              {result.serverEngine.storage.toUpperCase()}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#06070a] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-neutral-400">
              <ShieldCheck className="h-3 w-3 text-sky-400" />
              ISO/IEC 30107-3 Aligned
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-[#f4f2ed] transition hover:bg-white/[0.08]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              onClick={onRestart}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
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
