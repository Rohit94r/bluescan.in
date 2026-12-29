"use client";

import { Pin, RefreshCw, Scan, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { BluScanShell } from "@/components/BluScanShell";
import { Card, Empty, ghostButton, gradeTone, inset, muted, Pill, primaryButton } from "@/components/ui";
import { MAX_LOCAL_VENDORS } from "@/lib/storage";
import type { ScanMode } from "@/lib/types";
import { closeScan, deleteScan, openScan, removeVendor, startScan, useWorkspace } from "@/lib/workspace";

export function WorkspaceView() {
  const router = useRouter();
  const { scans, vendors } = useWorkspace();
  const scan = (target: string, mode: ScanMode) => {
    void startScan(target, mode);
    router.push("/");
  };
  const open = (id: string) => {
    openScan(id);
    router.push("/");
  };

  return (
    <BluScanShell>
      <div className="w-full max-w-5xl mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-semibold">Work Space</h1>
            <p className={`text-xs mt-1 ${muted}`}>Your vendors, pinned targets and scan history, saved in this browser.</p>
          </div>
          <button type="button" onClick={() => { closeScan(); router.push("/"); }} className={primaryButton}><Scan className="w-4 h-4" /> New scan</button>
        </div>

        <Card title={`Vendors (${vendors.length}/${MAX_LOCAL_VENDORS})`}>
          {vendors.length === 0 ? <Empty>No vendors yet. Use &ldquo;Add New Vendor&rdquo; in the sidebar to track up to {MAX_LOCAL_VENDORS}.</Empty> : (
            <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {vendors.map((v) => {
                const last = scans.find((s) => s.target === v.domain);
                return (
                  <li key={v.id} className={`${inset} p-4 flex flex-col gap-1 min-w-0`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-sm font-semibold truncate">{v.name}</span>
                      <Pill className={last ? gradeTone(last.trustGrade) : undefined}>{last ? last.trustGrade : "Not scanned"}</Pill>
                    </div>
                    <span className="font-mono text-xs text-blue-700 dark:text-blue-400 wrap-anywhere">{v.domain}</span>
                    <span className={`text-[11px] ${muted}`}>{v.category}</span>
                    <div className="flex flex-wrap gap-2 mt-3">
                      <button type="button" onClick={() => scan(v.domain, "Full Vendor Audit")} className={primaryButton}>Audit</button>
                      {last && <button type="button" onClick={() => open(last.id)} className={ghostButton}>Report</button>}
                      <button type="button" onClick={() => removeVendor(v.id)} className={ghostButton} aria-label={`Remove ${v.name}`}><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={`Reports (${scans.length})`}>
          {scans.length === 0 ? <Empty>No reports yet.</Empty> : (
            <ul className="space-y-2">
              {[...scans].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((s) => (
                <li key={s.id} className={`${inset} p-3 flex items-center gap-3`}>
                  <Pill className={gradeTone(s.trustGrade)}>{s.trustGrade}</Pill>
                  <button type="button" onClick={() => open(s.id)} className="flex-1 min-w-0 text-left cursor-pointer">
                    <span className="font-mono text-sm wrap-anywhere hover:underline">{s.target}</span>
                    {s.pinned && <Pin className="inline w-3 h-3 ml-1.5" aria-label="Pinned" />}
                    <span className={`block text-[11px] ${muted}`}>{s.score === null ? "No score" : `Score ${s.score}`}, {s.mode}, {new Date(s.timestamp).toLocaleString()}</span>
                  </button>
                  <button type="button" onClick={() => scan(s.target, s.mode)} className={ghostButton} aria-label={`Re-scan ${s.target}`}><RefreshCw className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => deleteScan(s.id)} className={ghostButton} aria-label={`Delete report for ${s.target}`}><Trash2 className="w-3.5 h-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </BluScanShell>
  );
}
