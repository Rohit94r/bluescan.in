"use client";

import { Radar, Terminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ghostButton, muted, primaryButton } from "@/components/ui";
import type { StageEvent, StageId, StageStatus } from "@/lib/types";
import type { ActiveScan } from "@/lib/workspace";

const STAGES: { id: StageId; label: string }[] = [
  { id: "dns", label: "DNS records" },
  { id: "tls", label: "TLS certificate" },
  { id: "http", label: "Page and headers" },
  { id: "network", label: "Network owner" },
  { id: "reputation", label: "Threat reputation" },
  { id: "exposure", label: "Exposed services and CVEs" },
  { id: "subdomains", label: "Subdomains" },
  { id: "seo", label: "SEO audit" },
  { id: "blog", label: "Blog and content" },
  { id: "lighthouse", label: "Lighthouse" },
];
const BADGE: Record<StageStatus, string> = {
  queued: "bg-dark-surface-container-high text-dark-outline",
  running: "bg-blue-500/20 text-blue-300",
  done: "bg-emerald-500/20 text-emerald-300",
  failed: "bg-amber-500/20 text-amber-300",
  skipped: "bg-dark-surface-container-high text-dark-on-surface-variant",
};
const LABEL: Record<StageStatus, string> = { queued: "Queued", running: "Running", done: "Done", failed: "No answer", skipped: "Skipped" };

/** Every row and log line here comes from the server while the scan runs. */
export function ScanTelemetryOverlay({ scan, onCancel, onRetry }: { scan: ActiveScan; onCancel: () => void; onRetry: () => void }) {
  const { target, mode, startedAt, events, error } = scan;
  const [now, setNow] = useState(startedAt);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [error]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [events.length]);

  const latest = useMemo(() => new Map<StageId, StageEvent>(events.map((e) => [e.id, e])), [events]);
  const settled = [...latest.values()].filter((e) => e.status !== "running").length;
  const percent = Math.round((settled / STAGES.length) * 100);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 py-6 md:py-10 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-4 py-3">
        <div className="min-w-0">
          <h1 className="font-headline text-base md:text-lg font-semibold wrap-anywhere">
            {error ? "Could not scan" : "Scanning"} <span className="font-mono text-blue-700 dark:text-blue-400">{target}</span>
          </h1>
          <p className={`text-xs ${muted}`}>{mode === "Full Vendor Audit" ? "Full Vendor Audit, up to a minute" : "Quick Scan, usually under 15 seconds"}</p>
        </div>
        {!error && <button type="button" onClick={onCancel} className={ghostButton}>Cancel scan</button>}
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-red-800 dark:text-red-200 wrap-anywhere">{error}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onCancel} className={ghostButton}>Back</button>
            <button type="button" onClick={onRetry} className={primaryButton}>Try again</button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-dark-on-surface">
            <div className="lg:col-span-4 rounded-2xl bg-[#090b10] border border-dark-outline-variant p-5 relative overflow-hidden flex flex-col justify-between">
              <div className="pointer-events-none absolute inset-x-0 h-16 bg-linear-to-b from-transparent via-blue-500/10 to-transparent animate-scanline" />
              <div className="relative mx-auto my-4 w-44 h-44" aria-hidden>
                <svg viewBox="0 0 220 220" className="w-full h-full">
                  <defs>
                    <linearGradient id="sweep-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.65" />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[32, 56, 80, 98].map((r) => <circle key={r} cx="110" cy="110" r={r} fill="none" stroke="#242a3b" strokeDasharray={r === 80 ? "4 4" : undefined} />)}
                  <line x1="110" y1="6" x2="110" y2="214" stroke="#1b202e" />
                  <line x1="6" y1="110" x2="214" y2="110" stroke="#1b202e" />
                  <g className="animate-radar-spin" style={{ transformOrigin: "110px 110px" }}>
                    <path d="M110,110 L110,12 A98,98 0 0,1 195,61 Z" fill="url(#sweep-grad)" opacity="0.55" />
                    <line x1="110" y1="110" x2="110" y2="12" stroke="#60a5fa" strokeWidth="1.75" />
                  </g>
                  <circle cx="110" cy="110" r="6" fill="#2563eb" stroke="#bfdbfe" strokeWidth="1.5" />
                </svg>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-dark-outline-variant/60">
                {[["Elapsed", `${(Math.max(0, now - startedAt) / 1000).toFixed(1)}s`], ["Stages", `${settled}/${STAGES.length}`]].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-dark-surface-container-low p-2.5 border border-dark-outline-variant/50">
                    <div className="text-[11px] text-dark-on-surface-variant">{label}</div>
                    <div className="font-mono text-sm font-semibold text-blue-300 tabular-nums mt-0.5">{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-8 rounded-2xl bg-dark-surface-container-low border border-dark-outline-variant p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <Radar className="w-[18px] h-[18px] text-blue-400" aria-hidden />
                <h2 className="font-headline text-sm font-semibold">Scan stages</h2>
              </div>
              <div role="progressbar" aria-label="Scan progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="w-full h-1.5 rounded-full bg-dark-surface-container-highest overflow-hidden">
                <div className="h-full bg-blue-500 transition-all duration-300" style={{ width: `${percent}%` }} />
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STAGES.map(({ id, label }) => {
                  const event = latest.get(id);
                  const status = event?.status ?? "queued";
                  return (
                    <li key={id} className={`rounded-xl p-3 border min-w-0 ${status === "running" ? "bg-dark-surface-container border-blue-500/40" : "bg-dark-surface-container/60 border-dark-outline-variant/50"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{label}</span>
                        <span className={`font-mono text-[11px] px-1.5 py-0.5 rounded shrink-0 ${BADGE[status]}`}>{LABEL[status]}</span>
                      </div>
                      <p className="text-[11px] text-dark-on-surface-variant mt-1 truncate" title={event?.detail}>{event?.detail ?? "Waiting for an earlier stage"}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl bg-[#090b10] border border-dark-outline-variant overflow-hidden text-dark-on-surface">
            <div className="flex items-center gap-2 px-4 py-2 bg-dark-surface-container-low border-b border-dark-outline-variant">
              <Terminal className="w-4 h-4 text-blue-400" aria-hidden />
              <span className="font-mono text-xs text-dark-on-surface-variant">Live scan log</span>
            </div>
            <div ref={logRef} className="h-44 overflow-y-auto p-4 font-mono text-xs space-y-1.5 scrollbar-themed">
              {events.map((e, i) => (
                <div key={i} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="text-dark-outline shrink-0 tabular-nums">{(e.atMs / 1000).toFixed(2)}s</span>
                  <span className={`shrink-0 px-1.5 rounded text-[11px] ${BADGE[e.status]}`}>{e.id}</span>
                  <span className="wrap-anywhere">{e.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
