import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { OrbCanvas3D } from "./OrbCanvas3D";

interface IntroSplashProps {
  onDone: () => void;
}

export function IntroSplash({ onDone }: IntroSplashProps) {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const start = Date.now();
    const duration = 2600;
    const tick = setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - start) / duration) * 100));
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(tick);
        setExiting(true);
        setTimeout(onDone, 400);
      }
    }, 30);
    return () => clearInterval(tick);
  }, [onDone]);

  const enter = () => {
    setExiting(true);
    setTimeout(onDone, 220);
  };

  const stageLabel =
    progress < 30
      ? "Initializing MediaPipe 3D landmark inspection channels"
      : progress < 65
      ? "Calibrating 2D FFT spectral & ELA forensics engines"
      : progress < 92
      ? "Verifying single-device cryptographic enclave"
      : "Biometric workbench ready";

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between bg-[#07080b] px-6 py-10 ${
        exiting ? "intro-exit" : ""
      }`}
    >
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.26em] text-slate-400">
        <span>Sentinex KYC</span>
        <span className="text-slate-600">·</span>
        <span>Enterprise Biometrics</span>
        <span className="text-slate-600">·</span>
        <span className="text-sky-400">3D CV</span>
      </div>

      <div className="w-full max-w-2xl">
        <OrbCanvas3D height={360} showStarfield />
      </div>

      <div className="flex w-full max-w-lg flex-col items-center gap-4">
        <div className="w-full space-y-2">
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-[#f4f2ed] transition-all duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span className="truncate">{stageLabel}</span>
            <span className="ml-3 shrink-0 tabular-nums text-[#f4f2ed]">
              {progress}%
            </span>
          </div>
        </div>

        <button
          onClick={enter}
          className="inline-flex items-center gap-2 rounded-full bg-[#f4f2ed] px-5 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
        >
          Enter Workbench
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
