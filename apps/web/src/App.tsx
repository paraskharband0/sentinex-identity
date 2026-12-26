import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { getDeviceId, shortDeviceTag } from "./core/device";
import { useRouter } from "./core/router";
import { Navbar } from "./components/Navbar";
import { SentinexLogo } from "./components/SentinexLogo";
import { HomePage } from "./pages/HomePage";
import { EnrollPage } from "./pages/EnrollPage";
import { VerifyPage } from "./pages/VerifyPage";
import { ForensicsPage } from "./pages/ForensicsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { TechnologyPage } from "./pages/TechnologyPage";

export default function App() {
  const { path, navigate } = useRouter();
  const deviceIdRef = useRef<string>(getDeviceId());
  const deviceTag = shortDeviceTag(deviceIdRef.current);

  const [apiOnline, setApiOnline] = useState(false);
  const [storage, setStorage] = useState("in-memory");

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/health");
        if (res.ok && active) {
          const d = (await res.json()) as { storage?: string };
          setApiOnline(true);
          setStorage(d.storage ?? "in-memory");
        } else if (active) {
          setApiOnline(false);
        }
      } catch {
        if (active) setApiOnline(false);
      }
    };
    void check();
    const timer = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="hud-grid flex min-h-screen flex-col bg-[#07080b] text-[#f4f2ed]">
      <Navbar
        path={path}
        onNavigate={navigate}
        deviceTag={deviceTag}
        apiOnline={apiOnline}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {path === "/" && (
          <HomePage
            deviceId={deviceIdRef.current}
            deviceTag={deviceTag}
            onNavigate={navigate}
          />
        )}
        {path === "/enroll" && (
          <EnrollPage
            deviceId={deviceIdRef.current}
            deviceTag={deviceTag}
            onNavigate={navigate}
          />
        )}
        {path === "/verify" && (
          <VerifyPage
            deviceId={deviceIdRef.current}
            deviceTag={deviceTag}
            onNavigate={navigate}
          />
        )}
        {path === "/forensics" && <ForensicsPage />}
        {path === "/history" && (
          <HistoryPage
            deviceId={deviceIdRef.current}
            onNavigate={navigate}
          />
        )}
        {path === "/technology" && (
          <TechnologyPage
            deviceTag={deviceTag}
            apiOnline={apiOnline}
            storage={storage}
            onNavigate={navigate}
          />
        )}
      </main>

      {/* Enterprise Corporate Footer */}
      <footer className="mt-16 border-t border-white/[0.08] bg-[#050608]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <SentinexLogo size="sm" showSubtitle />
            <p className="max-w-xs text-xs leading-relaxed text-slate-400">
              Enterprise biometric liveness and computer vision forensics running
              directly in the browser with zero raw video retention.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Platform
            </div>
            <ul className="space-y-2 text-slate-400">
              <li><button onClick={() => navigate("/")} className="transition hover:text-[#f4f2ed]">Overview</button></li>
              <li><button onClick={() => navigate("/verify")} className="transition hover:text-[#f4f2ed]">Live Verification Studio</button></li>
              <li><button onClick={() => navigate("/forensics")} className="transition hover:text-[#f4f2ed]">CV Forensics Lab</button></li>
              <li><button onClick={() => navigate("/history")} className="transition hover:text-[#f4f2ed]">Audit &amp; Analytics</button></li>
              <li><button onClick={() => navigate("/technology")} className="transition hover:text-[#f4f2ed]">Architecture &amp; Simulator</button></li>
            </ul>
          </div>

          <div className="space-y-3 text-xs">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Compliance &amp; Trust
            </div>
            <ul className="space-y-2 text-slate-400">
              <li>ISO/IEC 30107-3 PAD Alignment</li>
              <li>Zero Raw Video Streaming</li>
              <li>SHA-256 Sealed Keyframes</li>
              <li>Single-Device Data Isolation</li>
            </ul>
          </div>

          <div className="space-y-3 text-xs">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Environment
            </div>
            <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0c0e13] p-3.5 font-mono text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">API Status</span>
                <span className={apiOnline ? "text-emerald-400" : "text-slate-400"}>
                  {apiOnline ? "OPERATIONAL" : "STANDBY"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Store Mode</span>
                <span className="text-[#f4f2ed]">{storage.toUpperCase()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Device Scope</span>
                <span className="inline-flex items-center gap-1 text-sky-400">
                  <Lock className="h-2.5 w-2.5" />
                  {deviceTag}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.06] px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
            <span>© {new Date().getFullYear()} Sentinex Identity Technologies. All rights reserved.</span>
            <span>On-Device Inference · 478 3D Landmarks · 5-Layer Fusion</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
