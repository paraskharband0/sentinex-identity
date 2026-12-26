import {
  ArrowRight,
  Cpu,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  ScanFace,
  UserCheck,
} from "lucide-react";
import type { RoutePath } from "../core/router";
import { SentinexLogo } from "./SentinexLogo";

interface NavbarProps {
  path: RoutePath;
  onNavigate: (to: RoutePath) => void;
  deviceTag: string;
  apiOnline: boolean;
}

const TABS: { path: RoutePath; label: string; icon: typeof LayoutGrid }[] = [
  { path: "/", label: "Overview", icon: LayoutGrid },
  { path: "/enroll", label: "Biodata", icon: UserCheck },
  { path: "/verify", label: "Live Studio", icon: ScanFace },
  { path: "/forensics", label: "CV Lab", icon: ImageIcon },
  { path: "/history", label: "Audit Log", icon: History },
  { path: "/technology", label: "Platform", icon: Cpu },
];

export function Navbar({
  path,
  onNavigate,
  deviceTag,
  apiOnline,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#07080b]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          onClick={() => onNavigate("/")}
          className="transition hover:opacity-90"
          aria-label="Sentinex Identity Home"
        >
          <SentinexLogo size="md" showSubtitle />
        </button>

        {/* Center Navigation */}
        <nav className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.025] p-1 md:flex">
          {TABS.map((tab) => {
            const active = path === tab.path;
            return (
              <button
                key={tab.path}
                onClick={() => onNavigate(tab.path)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-[#f4f2ed] text-[#07080b] shadow-sm"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-[#f4f2ed]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right Utility & CTA */}
        <div className="flex shrink-0 items-center gap-2.5">
          <span
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] lg:inline-flex ${
              apiOnline
                ? "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300"
                : "border-white/[0.08] bg-white/[0.03] text-slate-400"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiOnline ? "bg-emerald-400" : "bg-slate-500"
              }`}
            />
            {apiOnline ? "All Systems Operational" : "API Standby"}
          </span>

          <span className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-400 xl:inline-flex">
            <Lock className="h-2.5 w-2.5 text-sky-400" />
            {deviceTag}
          </span>

          {path !== "/verify" ? (
            <button
              onClick={() => onNavigate("/verify")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-1.5 text-xs font-semibold text-[#07080b] transition hover:bg-white"
            >
              <span>Start Verification</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 font-mono text-[10px] font-medium text-sky-300">
              Studio Active
            </span>
          )}
        </div>
      </div>

      {/* Mobile Navigation Strip */}
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-white/[0.06] px-3 py-1.5 md:hidden">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = path === tab.path;
          return (
            <button
              key={tab.path}
              onClick={() => onNavigate(tab.path)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                active
                  ? "bg-[#f4f2ed] text-[#07080b]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="h-3 w-3" />
              {tab.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
