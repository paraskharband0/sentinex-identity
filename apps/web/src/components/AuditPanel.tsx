import { useCallback, useEffect, useState } from "react";
import { Download, History, Lock, RefreshCw, Trash2 } from "lucide-react";
import type { VerificationResult } from "@kyc/shared";
import { shortDeviceTag } from "../core/device";

interface AuditEntry extends VerificationResult {
  frameCount: number;
  durationMs: number;
}

interface AuditPanelProps {
  deviceId: string;
  refreshKey: number;
}

export function AuditPanel({ deviceId, refreshKey }: AuditPanelProps) {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [storage, setStorage] = useState("in-memory");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/audit", {
        headers: { "x-device-id": deviceId },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items: AuditEntry[];
          storage: string;
        };
        setItems(data.items);
        setStorage(data.storage);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const exportJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            deviceTag: shortDeviceTag(deviceId),
            exportedAt: new Date().toISOString(),
            scope: "device-only",
            items,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentinex-audit-${shortDeviceTag(deviceId)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    const header =
      "sessionId,verdict,riskScore,confidence,frameCount,durationMs,reasonCodes,evaluatedAt";
    const rows = items.map((i) =>
      [
        i.sessionId,
        i.verdict,
        i.riskScore,
        i.confidence,
        i.frameCount,
        i.durationMs,
        `"${i.reasonCodes.join("|")}"`,
        i.evaluatedAt,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentinex-audit-${shortDeviceTag(deviceId)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearHistory = async () => {
    const res = await fetch("/api/audit", {
      method: "DELETE",
      headers: { "x-device-id": deviceId },
    });
    if (res.ok) setItems([]);
  };

  return (
    <section className="surface-3d rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <History className="h-4 w-4 text-sky-400" />
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
            Device Audit Log
          </h2>
          <span className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[9px] text-sky-300">
            <Lock className="h-2.5 w-2.5" />
            {shortDeviceTag(deviceId)}
          </span>
          <span className="rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[9px] text-slate-400">
            {storage}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={exportJson}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <Download className="h-3 w-3" /> JSON
          </button>
          <button
            onClick={exportCsv}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <Download className="h-3 w-3" /> CSV
          </button>
          <button
            onClick={clearHistory}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
          <button
            onClick={load}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.1] bg-[#06070a] py-5 text-center font-mono text-[11px] text-slate-500">
          No verification sessions recorded on {shortDeviceTag(deviceId)} yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="font-mono text-[10px] uppercase text-slate-500">
              <tr className="border-b border-white/[0.07]">
                <th className="py-2 pr-3">Session</th>
                <th className="py-2 pr-3">Verdict</th>
                <th className="py-2 pr-3">Risk</th>
                <th className="py-2 pr-3">Frames</th>
                <th className="py-2 pr-3">Reasons</th>
                <th className="py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono text-[11px]">
              {items.map((item) => {
                const badge =
                  item.verdict === "PASS"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                    : item.verdict === "REVIEW"
                    ? "border-sky-500/35 bg-sky-500/10 text-sky-300"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-300";
                return (
                  <tr key={item.sessionId} className="text-slate-300">
                    <td className="py-2 pr-3 text-slate-500">{item.sessionId.slice(0, 8)}</td>
                    <td className="py-2 pr-3">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge}`}>
                        {item.verdict}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-[#f4f2ed]">{item.riskScore}/100</td>
                    <td className="py-2 pr-3">{item.frameCount}</td>
                    <td className="py-2 pr-3 text-[10px] text-slate-400">{item.reasonCodes.join(", ")}</td>
                    <td className="py-2 text-slate-500">{new Date(item.evaluatedAt).toLocaleTimeString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
