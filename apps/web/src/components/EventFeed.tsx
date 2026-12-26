import { Terminal } from "lucide-react";

export type EventLevel = "info" | "ok" | "warn" | "alert";

export interface VerificationEvent {
  id: number;
  time: string;
  level: EventLevel;
  tag: string;
  message: string;
}

interface EventFeedProps {
  events: VerificationEvent[];
  counters: {
    blinks: number;
    maxYawAbs: number;
    maxSmile: number;
    maxJaw: number;
    frames: number;
    keyframes: number;
  };
}

export function EventFeed({ events, counters }: EventFeedProps) {
  return (
    <section className="surface-3d rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-sky-400" />
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
            Live Forensic Event Feed
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Frames <strong className="text-[#f4f2ed]">{counters.frames}</strong>
          </span>
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Blinks <strong className="text-sky-400">{counters.blinks}</strong>
          </span>
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Yaw <strong className="text-[#f4f2ed]">{counters.maxYawAbs.toFixed(0)}°</strong>
          </span>
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Smile <strong className="text-emerald-400">{Math.round(counters.maxSmile * 100)}%</strong>
          </span>
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Jaw <strong className="text-sky-400">{Math.round(counters.maxJaw * 100)}%</strong>
          </span>
          <span className="rounded border border-white/[0.08] bg-[#06070a] px-2 py-0.5 text-slate-400">
            Keys <strong className="text-[#f4f2ed]">{counters.keyframes}</strong>
          </span>
        </div>
      </div>

      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
        {events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#06070a] py-6 text-center text-slate-500">
            Start verification to monitor every detection, blink, pose shift,
            and server handshake in real time.
          </div>
        ) : (
          events.map((ev) => (
            <div
              key={ev.id}
              className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-[#06070a] px-3 py-1.5"
            >
              <span className="shrink-0 text-[10px] text-slate-500">
                {ev.time}
              </span>
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                  ev.level === "ok"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                    : ev.level === "warn"
                    ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                    : ev.level === "alert"
                    ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                    : "border-sky-500/35 bg-sky-500/10 text-sky-300"
                }`}
              >
                {ev.tag}
              </span>
              <span className="text-slate-200">{ev.message}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
