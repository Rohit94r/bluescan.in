"use client";

import { Globe } from "lucide-react";
import { useState } from "react";
import { BluScanShell } from "@/components/BluScanShell";
import { BootSplash } from "@/components/BootSplash";
import { CyberScene } from "@/components/CyberScene";
import { ScanResultsView } from "@/components/ScanResultsView";
import { ScanTelemetryOverlay } from "@/components/ScanTelemetryOverlay";
import { gradeTone } from "@/components/ui";
import { MAX_LOCAL_VENDORS, MAX_STORAGE_MB } from "@/lib/storage";
import type { ScanMode } from "@/lib/types";
import { cancelScan, clearWorkspace, closeScan, deleteScan, openScan, startScan, togglePin, useWorkspace } from "@/lib/workspace";

export function ScannerApp() {
  const { scans, vendors, storageMb, openScanId, running } = useWorkspace();
  const [targetInput, setTargetInput] = useState("");
  const [mode, setMode] = useState<ScanMode>("Quick Scan");
  const pinnedScans = scans.filter((s) => s.pinned);
  const activeScan = scans.find((s) => s.id === openScanId);

  const handleExportAllJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ scans, vendors }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "darkscan-local-workspace.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const handleClearCache = () => {
    if (window.confirm("Delete all saved reports and vendors from this browser?")) clearWorkspace();
  };

  return (
    <BluScanShell immersive={!running && !activeScan}>
      <BootSplash />
      {running ? (
        <ScanTelemetryOverlay scan={running} onCancel={cancelScan} onRetry={() => void startScan(running.target, running.mode)} />
      ) : activeScan ? (
        <ScanResultsView key={activeScan.id} scan={activeScan} onBack={closeScan} onRescan={(t, m) => void startScan(t, m)} onTogglePin={togglePin} onDelete={deleteScan} />
      ) : (
        <>
          <section className="dark relative isolate flex items-center min-h-[640px] h-svh text-white">
            <CyberScene />
            <div className="relative w-full px-5 md:pl-[8%] pt-[38svh] md:pt-14 pb-6 md:pb-0">
              <div className="max-w-xl">
                <p className="font-display font-medium text-base md:text-2xl text-[#4dffeb]">SCAN ANY WEBSITE</p>
                <h1 className="font-display font-bold text-4xl sm:text-5xl lg:text-6xl mt-2 whitespace-nowrap">
                  DARK <span className="text-[#4dffeb]">SCAN</span>
                </h1>
                <dl className="hidden md:block mt-6 max-w-md font-display text-lg">
                  {[["SECURITY:", "TLS, HEADERS, CVES, MALWARE"], ["SEO & BLOG:", "PAGES, LINKS, FEED, POSTS"]].map(([label, value]) => (
                    <div key={label} className="py-4 border-b border-white/25">
                      <dt className="font-medium">{label}</dt>
                      <dd className="font-medium text-[#4dffeb]">{value}</dd>
                    </div>
                  ))}
                </dl>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void startScan(targetInput, mode);
                  }}
                  className="mt-6 max-w-md flex flex-col sm:flex-row gap-3"
                >
                  <div className="sm:flex-1 shrink-0 sm:shrink flex items-center rounded-full bg-black/60 border-2 border-white/35 focus-within:border-[#4dffeb] px-4 h-12 transition-colors">
                    <Globe className="w-[18px] h-[18px] mr-3 shrink-0" aria-hidden />
                    <input
                      type="text"
                      required
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={targetInput}
                      onChange={(e) => setTargetInput(e.target.value)}
                      placeholder="yourwebsite.com or 8.8.8.8"
                      aria-label="Enter domain or IP address"
                      className="w-full min-w-0 bg-transparent font-mono text-base md:text-sm placeholder:text-white/65 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-12 px-6 whitespace-nowrap rounded-full border-2 border-[#4dffeb] bg-black/70 font-display font-medium shadow-[0_0_18px_rgba(77,255,235,0.6),inset_0_0_10px_rgba(77,255,235,0.35)] hover:bg-[#4dffeb] hover:text-black transition-colors cursor-pointer"
                  >
                    Scan Now
                  </button>
                </form>
                <div className="flex items-center gap-2 mt-4">
                  {(["Quick Scan", "Full Vendor Audit"] as ScanMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                      className={`px-3.5 py-1.5 rounded-full font-label text-xs font-medium border transition-colors cursor-pointer ${mode === m ? "bg-[#4dffeb] border-[#4dffeb] text-black" : "bg-black/50 border-white/35 hover:border-white"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-white/80">
                  {mode === "Quick Scan"
                    ? "Audits the homepage in seconds."
                    : "Also crawls up to 40 inner pages, finds subdomains and tests old TLS versions."}
                </p>
              </div>
            </div>
          </section>
          <div className="w-full max-w-4xl mx-auto px-4 py-10">
            <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 ">
              {/* Pinned & Monitored */}
              <div className="rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant/80 p-5 flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Pinned
                  </h2>
                  <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-outline">
                    {pinnedScans.length} targets
                  </span>
                </div>

                {pinnedScans.length === 0 ? (
                  <div className="my-auto py-4 text-center">
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-outline">
                      Pin a report to keep it here and re-scan it later.
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {pinnedScans.slice(0, 3).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openScan(p.id)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-left cursor-pointer"
                      >
                        <span className="font-mono text-xs truncate">{p.target}</span>
                        <span className={`font-mono text-[11px] px-1.5 rounded ${gradeTone(p.trustGrade)}`}>
                          {p.trustGrade}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Your Data & Privacy */}
              <div className="rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant/80 p-5 flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Your Data &amp; Privacy
                  </h2>
                  <span className="font-label text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-medium">
                    This browser only
                  </span>
                </div>

                <div className="space-y-2 my-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-outline">
                      Cloud history
                    </span>
                    <span className="font-mono">None</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-outline">
                      Local Storage
                    </span>
                    <span className="font-mono text-light-on-surface dark:text-dark-on-surface">
                      {((storageMb / MAX_STORAGE_MB) * 100).toFixed(1)}% used
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-outline">
                      Stored History
                    </span>
                    <span className="font-mono text-light-on-surface dark:text-dark-on-surface">
                      {scans.length} scans · {vendors.length}/{MAX_LOCAL_VENDORS} vendors
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant/60 text-xs">
                  <button
                    type="button"
                    onClick={handleExportAllJson}
                    className="font-label text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCache}
                    className="font-label text-light-on-surface-variant dark:text-dark-outline hover:text-red-400 transition-colors cursor-pointer"
                  >
                    Clear local cache
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </BluScanShell>
  );
}
