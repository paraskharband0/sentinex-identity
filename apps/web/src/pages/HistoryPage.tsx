import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Download,
  History,
  Lock,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type { Verdict, VerificationResult } from "@kyc/shared";
import { shortDeviceTag } from "../core/device";
import type { RoutePath } from "../core/router";

interface AuditEntry extends VerificationResult {
  frameCount: number;
  durationMs: number;
}

interface HistoryPageProps {
  deviceId: string;
  onNavigate: (to: RoutePath) => void;
}

export function HistoryPage({ deviceId, onNavigate }: HistoryPageProps) {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [storage, setStorage] = useState("in-memory");
  const [loading, setLoading] = useState(false);
  const [filterVerdict, setFilterVerdict] = useState<"ALL" | Verdict>("ALL");
  const [query, setQuery] = useState("");
  const deviceTag = shortDeviceTag(deviceId);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/audit", {
        headers: { "x-device-id": deviceId },
      });
      if (res.ok) {
        const data = (await res.json()) as { items: AuditEntry[]; storage: string };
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
  }, [load]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filterVerdict !== "ALL" && item.verdict !== filterVerdict) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return `${item.sessionId} ${item.reasonCodes.join(" ")} ${item.verdict}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [items, filterVerdict, query]);

  const stats = useMemo(() => {
    const total = items.length;
    const passCount = items.filter((i) => i.verdict === "PASS").length;
    const avgRisk = total > 0 ? Math.round(items.reduce((a, b) => a + b.riskScore, 0) / total) : 0;
    const passRate = total > 0 ? Math.round((passCount / total) * 100) : 0;
    return { total, passRate, avgRisk, latest: items[0]?.verdict ?? "—" };
  }, [items]);

  const exportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ deviceTag, exportedAt: new Date().toISOString(), scope: "device-only", items }, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentinex-audit-${deviceTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    const header = "sessionId,verdict,riskScore,confidence,frameCount,durationMs,reasonCodes,evaluatedAt";
    const rows = items.map((i) =>
      [i.sessionId, i.verdict, i.riskScore, i.confidence, i.frameCount, i.durationMs, `"${i.reasonCodes.join("|")}"`, i.evaluatedAt].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentinex-audit-${deviceTag}.csv`;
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#f4f2ed]">
              Audit &amp; History
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300">
              <Lock className="h-2.5 w-2.5" />
              {deviceTag}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Device-isolated verification records, pass-rate analytics, and risk trend ({storage}).
          </p>
        </div>

        <button
          onClick={() => onNavigate("/verify")}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f2ed] px-4 py-2 text-xs font-semibold text-[#07080b] transition hover:bg-white"
        >
          New Verification
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card-3d rounded-xl p-4">
          <div className="font-mono text-[10px] uppercase text-slate-500">Total Scans</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#f4f2ed]">{stats.total}</div>
        </div>
        <div className="card-3d rounded-xl p-4">
          <div className="font-mono text-[10px] uppercase text-slate-500">Pass Rate</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">{stats.passRate}%</div>
        </div>
        <div className="card-3d rounded-xl p-4">
          <div className="font-mono text-[10px] uppercase text-slate-500">Avg Risk</div>
          <div className="mt-1 font-mono text-2xl font-bold text-sky-400">
            {stats.avgRisk}<span className="text-xs font-normal text-slate-500">/100</span>
          </div>
        </div>
        <div className="card-3d rounded-xl p-4">
          <div className="font-mono text-[10px] uppercase text-slate-500">Latest</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#f4f2ed]">{stats.latest}</div>
        </div>
      </div>

      {/* Risk Trend */}
      {items.length > 0 && (
        <section className="surface-3d rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#f4f2ed]">
              Risk Score Trend
            </h2>
            <span className="font-mono text-[10px] text-slate-500">Lower is safer (0–100)</span>
          </div>
          <div className="flex h-32 items-end gap-2 rounded-xl border border-white/[0.06] bg-[#06070a] p-3">
            {items.slice(0, 20).reverse().map((entry) => {
              const h = Math.max(8, entry.riskScore);
              const barCls =
                entry.verdict === "PASS" ? "bg-emerald-400" : entry.verdict === "REVIEW" ? "bg-sky-400" : "bg-rose-500";
              return (
                <div
                  key={entry.sessionId}
                  className="group flex flex-1 flex-col items-center justify-end gap-1"
                  title={`${entry.verdict} — Risk ${entry.riskScore}/100`}
                >
                  <span className="font-mono text-[9px] text-slate-400 opacity-0 transition group-hover:opacity-100">
                    {entry.riskScore}
                  </span>
                  <div className={`w-full max-w-[32px] rounded-t ${barCls}`} style={{ height: `${h}%` }} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search + Filters + Table */}
      <section className="surface-3d rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search session or code..."
                className="rounded-full border border-white/[0.1] bg-[#06070a] py-1.5 pl-8 pr-3 font-mono text-[11px] text-[#f4f2ed] placeholder-slate-500 focus:border-sky-400/60 focus:outline-none"
              />
            </div>
            {(["ALL", "PASS", "REVIEW", "REJECT"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setFilterVerdict(v)}
                className={`rounded-full border px-2.5 py-1 font-mono text-[10px] transition ${
                  filterVerdict === v
                    ? "border-[#f4f2ed] bg-[#f4f2ed] text-[#07080b] font-semibold"
                    : "border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-slate-200"
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button onClick={exportJson} disabled={items.length === 0} className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08] disabled:opacity-40">
              <Download className="h-3 w-3" /> JSON
            </button>
            <button onClick={exportCsv} disabled={items.length === 0} className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08] disabled:opacity-40">
              <Download className="h-3 w-3" /> CSV
            </button>
            <button onClick={clearHistory} disabled={items.length === 0} className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-40">
              <Trash2 className="h-3 w-3" /> Clear
            </button>
            <button onClick={load} className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/[0.08]">
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.1] bg-[#06070a] py-10 text-center">
            <History className="h-7 w-7 text-slate-600" />
            <p className="font-mono text-[11px] text-slate-500">
              {items.length === 0 ? "No verification sessions recorded on this device yet." : "No sessions match your filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="font-mono text-[10px] uppercase text-slate-500">
                <tr className="border-b border-white/[0.07]">
                  <th className="py-2.5 pr-3">Session</th>
                  <th className="py-2.5 pr-3">Verdict</th>
                  <th className="py-2.5 pr-3">Risk</th>
                  <th className="py-2.5 pr-3">Confidence</th>
                  <th className="py-2.5 pr-3">Frames</th>
                  <th className="py-2.5 pr-3">Reasons</th>
                  <th className="py-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono text-[11px]">
                {filtered.map((item) => {
                  const badge =
                    item.verdict === "PASS"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      : item.verdict === "REVIEW"
                      ? "border-sky-500/35 bg-sky-500/10 text-sky-300"
                      : "border-rose-500/35 bg-rose-500/10 text-rose-300";
                  return (
                    <tr key={item.sessionId} className="text-slate-300">
                      <td className="py-2.5 pr-3 text-slate-500">{item.sessionId.slice(0, 8)}</td>
                      <td className="py-2.5 pr-3"><span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge}`}>{item.verdict}</span></td>
                      <td className="py-2.5 pr-3 text-[#f4f2ed]">{item.riskScore}/100</td>
                      <td className="py-2.5 pr-3">{item.confidence}%</td>
                      <td className="py-2.5 pr-3">{item.frameCount}</td>
                      <td className="py-2.5 pr-3 text-[10px] text-slate-400">{item.reasonCodes.join(", ")}</td>
                      <td className="py-2.5 text-slate-500">{new Date(item.evaluatedAt).toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
