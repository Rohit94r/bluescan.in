"use client";

import { ArrowLeft, Download, ExternalLink, Pin, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { byUrgency, Card, CheckList, Empty, ghostButton, gradeTone, inset, muted, Pill, primaryButton, scoreTone, tone } from "@/components/ui";
import type { Category, PageReport, ScanMode, ScanResult } from "@/lib/types";

const TABS = ["Overview", "Security", "SEO", "Blog & Content", "Infrastructure", "Threats", "Evidence"] as const;
type ResultTab = (typeof TABS)[number];

const CATEGORY: Record<Category, { label: string; tab: ResultTab }> = {
  security: { label: "Security", tab: "Security" },
  email: { label: "Email", tab: "Security" },
  privacy: { label: "Privacy", tab: "Security" },
  seo: { label: "SEO", tab: "SEO" },
  content: { label: "Content", tab: "Blog & Content" },
};

interface ScanResultsViewProps {
  scan: ScanResult;
  onBack: () => void;
  onRescan: (target: string, mode: ScanMode) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
}

function downloadFile(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Scanned sites control some of this text, so cells that a spreadsheet would run as a formula are neutralised. */
const csv = (rows: (string | number | null | undefined)[][]) =>
  rows.map((r) => r.map((v) => {
    const text = String(v ?? "");
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n");

const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "Unknown");

/** The target was validated as a plain hostname or IP on the server, so it is safe to place in a command. */
function verifyCommands({ target, isIp }: ScanResult): string {
  const host = target.includes(":") ? `[${target}]` : target;
  return [
    ...(isIp ? [] : [`dig +short A ${target}`, `dig +short TXT ${target}`, `dig +short TXT _dmarc.${target}`]),
    `curl -sI https://${host}/`,
    `echo | openssl s_client -connect ${host}:443${isIp ? "" : ` -servername ${target}`} 2>/dev/null | openssl x509 -noout -issuer -dates`,
  ].join("\n");
}

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={muted}>{label}</dt>
          <dd className="font-medium mt-0.5 wrap-anywhere">{value || "Unknown"}</dd>
        </div>
      ))}
    </dl>
  );
}

function PageTable({ pages }: { pages: PageReport[] }) {
  return (
    <div className="overflow-x-auto scrollbar-themed">
      <table className="w-full text-xs text-left min-w-[600px]">
        <thead className={muted}>
          <tr>{["Page", "Title", "Words", "Issues"].map((h) => <th key={h} className="font-medium pb-2 pr-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {pages.map((p) => (
            <tr key={p.url} className="border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 align-top">
              <td className="py-2 pr-3 font-mono max-w-60 wrap-anywhere">
                <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{new URL(p.url).pathname}</a>
              </td>
              <td className="py-2 pr-3 max-w-64 wrap-anywhere">{p.title ?? "None"}</td>
              <td className="py-2 pr-3 tabular-nums">{p.wordCount}</td>
              <td className="py-2">{p.issues.length ? <span className="text-amber-800 dark:text-amber-300">{p.issues.join(", ")}</span> : <span className={muted}>None</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScanResultsView({ scan, onBack, onRescan, onTogglePin, onDelete }: ScanResultsViewProps) {
  const [tab, setTab] = useState<ResultTab>("Overview");
  const [subSearch, setSubSearch] = useState("");
  const inCategory = (...categories: Category[]) => scan.checks.filter((c) => categories.includes(c.category));
  const priorities = useMemo(
    () => scan.checks.filter((c) => c.status === "fail" || c.status === "warn").sort(byUrgency).slice(0, 6),
    [scan.checks]
  );
  const subdomains = scan.subdomains.filter((s) => s.includes(subSearch.trim().toLowerCase()));
  const delta = scan.score !== null && scan.previousScore != null ? scan.score - scan.previousScore : null;
  const fileBase = `darkscan-${scan.target.replace(/[^a-z0-9.-]/gi, "_")}`;

  const exportCsv = () =>
    downloadFile(`${fileBase}-findings.csv`, csv([
      ["Category", "Check", "Status", "Impact", "Detail", "Fix"],
      ...[...scan.checks].sort(byUrgency).map((c) => [c.category, c.title, c.status, c.severity, c.detail, c.fix]),
      ...scan.cves.map((c) => ["cve", c.id, "match", c.severity.toLowerCase(), `${c.component}: ${c.summary}`, c.url]),
    ]), "text/csv;charset=utf-8");

  return (
    <div className="w-full max-w-6xl mx-auto px-4 md:px-6 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={onBack} className={`${ghostButton} w-9 h-9 justify-center px-0! shrink-0`} aria-label="Back to new scan">
            <ArrowLeft className="w-[18px] h-[18px]" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-headline text-lg md:text-xl font-semibold wrap-anywhere">{scan.target}</h1>
              <Pill className={gradeTone(scan.trustGrade)}>Grade {scan.trustGrade} · {scan.riskLabel}</Pill>
            </div>
            <p className={`font-mono text-xs mt-0.5 wrap-anywhere ${muted}`}>
              {[scan.ipAddress, scan.network.asn, scan.network.asnName].filter(Boolean).join(" · ")}
            </p>
            <p className={`text-xs mt-0.5 ${muted}`}>
              {scan.mode} on {new Date(scan.timestamp).toLocaleString()} in {(scan.durationMs / 1000).toFixed(1)}s
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onTogglePin(scan.id)} aria-pressed={scan.pinned} className={`${ghostButton} ${scan.pinned ? "border-[#2563eb]! text-blue-700 dark:text-blue-300" : ""}`}>
            <Pin className="w-4 h-4" /> {scan.pinned ? "Pinned" : "Pin"}
          </button>
          <button type="button" onClick={() => downloadFile(`${fileBase}.json`, JSON.stringify(scan, null, 2), "application/json")} className={ghostButton}>
            <Download className="w-4 h-4" /> JSON
          </button>
          <button type="button" onClick={exportCsv} className={ghostButton}><Download className="w-4 h-4" /> CSV</button>
          <button type="button" onClick={() => onDelete(scan.id)} className={ghostButton} aria-label="Delete this report"><Trash2 className="w-4 h-4" /></button>
          {scan.mode === "Quick Scan" && (
            <button type="button" onClick={() => onRescan(scan.target, "Full Vendor Audit")} className={ghostButton}>Run full audit</button>
          )}
          <button type="button" onClick={() => onRescan(scan.target, scan.mode)} className={primaryButton}><RefreshCw className="w-4 h-4" /> Re-scan</button>
        </div>
      </div>

      <div role="tablist" aria-label="Report sections" className="flex items-center gap-1.5 overflow-x-auto border-b border-light-outline-variant dark:border-dark-outline-variant pb-2 scrollbar-themed">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg font-label text-xs md:text-sm transition-colors whitespace-nowrap cursor-pointer ${tab === t ? "bg-[#2563eb] text-white font-medium" : `${muted} hover:bg-light-surface-container dark:hover:bg-dark-surface-container`}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-4" title="Overall score">
              <div className="flex items-center gap-4">
                <div className={`w-20 h-20 shrink-0 rounded-full flex items-center justify-center font-headline text-2xl font-bold ${gradeTone(scan.trustGrade)}`}>{scan.trustGrade}</div>
                <div>
                  <p className="font-headline text-2xl font-semibold tabular-nums">{scan.score ?? "No score"}{scan.score !== null && <span className={`text-sm font-normal ${muted}`}> / 100</span>}</p>
                  <p className={`text-xs ${muted}`}>{scan.riskLabel}</p>
                  {delta !== null && <p className="text-xs mt-1">{delta === 0 ? "No change since the last scan" : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} since the last scan`}</p>}
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-8" title="Score by area">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {scan.categories.map((c) => (
                  <button key={c.category} type="button" onClick={() => setTab(CATEGORY[c.category].tab)} className={`${inset} p-3 text-left hover:border-[#2563eb] transition-colors cursor-pointer`}>
                    <div className={`text-xs ${muted}`}>{CATEGORY[c.category].label}</div>
                    <div className="mt-1.5"><span className={`font-mono text-base font-semibold px-2 py-0.5 rounded ${scoreTone(c.score)}`}>{c.score ?? "n/a"}</span></div>
                    <div className={`text-[11px] mt-2 ${muted}`}>{c.score === null ? "Not measured" : `${c.failed} failed, ${c.warned} to improve`}</div>
                  </button>
                ))}
              </div>
            </Card>
          </div>
          {scan.notices.length > 0 && (
            <Card title="Limits of this scan">
              <ul className="space-y-1.5">
                {scan.notices.map((n) => (
                  <li key={n} className={`flex gap-2 text-xs ${muted}`}><TriangleAlert className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden /><span className="wrap-anywhere">{n}</span></li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Fix these first">
            {priorities.length ? <CheckList checks={priorities} /> : <Empty>{scan.score === null ? "There was not enough data to find problems." : "Every check that ran has passed."}</Empty>}
          </Card>
        </>
      )}

      {tab === "Security" && (
        <>
          <Card title="Security"><CheckList checks={inCategory("security")} /></Card>
          <Card title="Email authentication"><CheckList checks={inCategory("email")} /></Card>
          <Card title="Privacy"><CheckList checks={inCategory("privacy")} /></Card>
          <Card title="TLS certificate" aside={scan.ssl && <Pill className={scan.ssl.valid ? tone.good : tone.bad}>{scan.ssl.valid ? "Trusted" : "Not trusted"}</Pill>}>
            {scan.ssl ? (
              <Facts items={[
                ["Issuer", scan.ssl.issuer], ["Subject", scan.ssl.subject],
                ["Valid", `${date(scan.ssl.validFrom)} to ${date(scan.ssl.validTo)}`], ["Days remaining", scan.ssl.daysRemaining],
                ["Protocol and cipher", `${scan.ssl.protocol}, ${scan.ssl.cipher}`],
                ["Names covered", scan.ssl.sans.slice(0, 8).join(", ") + (scan.ssl.sans.length > 8 ? ` and ${scan.ssl.sans.length - 8} more` : "")],
              ]} />
            ) : <Empty>No certificate could be read from port 443.</Empty>}
          </Card>
        </>
      )}

      {tab === "SEO" && (
        <>
          {scan.lighthouse && (
            <Card title="Lighthouse (mobile)">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {([["Performance", scan.lighthouse.performance], ["Accessibility", scan.lighthouse.accessibility], ["Best practices", scan.lighthouse.bestPractices], ["SEO", scan.lighthouse.seo]] as const).map(([label, value]) => (
                  <div key={label} className={`${inset} p-3`}>
                    <div className={`text-xs ${muted}`}>{label}</div>
                    <span className={`inline-block mt-1.5 font-mono text-base font-semibold px-2 py-0.5 rounded ${scoreTone(value)}`}>{value ?? "n/a"}</span>
                  </div>
                ))}
              </div>
              <p className={`text-xs mt-3 ${muted}`}>Largest Contentful Paint {scan.lighthouse.lcp ?? "n/a"}, layout shift {scan.lighthouse.cls ?? "n/a"}, blocking time {scan.lighthouse.tbt ?? "n/a"}.</p>
            </Card>
          )}
          <Card title="SEO checks"><CheckList checks={inCategory("seo")} /></Card>
          {scan.seo && scan.seo.brokenLinks.length > 0 && (
            <Card title="Broken pages">
              <ul className="space-y-1.5 font-mono text-xs">{scan.seo.brokenLinks.map((b) => <li key={b.url} className="wrap-anywhere"><Pill className={tone.bad}>{b.status}</Pill> {b.url}</li>)}</ul>
            </Card>
          )}
          {scan.seo && (
            <Card title={`Pages audited (${1 + scan.seo.pages.length})`} aside={scan.mode === "Quick Scan" && <span className={`text-xs ${muted}`}>A full audit crawls up to 40 more</span>}>
              <PageTable pages={[scan.seo.home, ...scan.seo.pages]} />
            </Card>
          )}
        </>
      )}

      {tab === "Blog & Content" && (
        <>
          <Card title="Content checks"><CheckList checks={inCategory("content")} /></Card>
          {scan.blog && (scan.blog.url || scan.blog.feedUrl) && (
            <>
              <Card title="Blog">
                <Facts items={[
                  ["Location", scan.blog.url ?? "Feed only"], ["Feed", scan.blog.feedUrl ?? "None found"],
                  ["Last published", date(scan.blog.lastPublished)], ["Average gap between posts", scan.blog.cadenceDays === null ? null : `${scan.blog.cadenceDays} days`],
                ]} />
              </Card>
              {scan.blog.audited.length > 0 && <Card title={`Posts audited (${scan.blog.audited.length})`}><PageTable pages={scan.blog.audited} /></Card>}
              <Card title="Posts found">
                <ul className="space-y-2">
                  {scan.blog.posts.map((p) => (
                    <li key={p.url} className={`${inset} px-3 py-2 flex items-center justify-between gap-3 text-xs`}>
                      <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline wrap-anywhere">{p.title}</a>
                      {p.published && <span className={`shrink-0 ${muted}`}>{date(p.published)}</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </>
      )}

      {tab === "Infrastructure" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Hosting">
            <Facts items={[
              ["IP address", scan.ipAddress], ["Network", [scan.network.asn, scan.network.asnName].filter(Boolean).join(" ")],
              ["Prefix", scan.network.prefix], ["Registered country", scan.network.country],
              ["Final URL", scan.finalUrl], ["First response", scan.responseTimeMs === null ? null : `${scan.responseTimeMs} ms (HTTP ${scan.httpStatus})`],
            ]} />
          </Card>
          <Card title="Domain registration">
            {scan.registration ? (
              <Facts items={[["Domain", scan.registration.domain], ["Registrar", scan.registration.registrar], ["Registered", date(scan.registration.created)], ["Expires", date(scan.registration.expires)]]} />
            ) : <Empty>No registration data for this target.</Empty>}
          </Card>
          <Card title="Technology">
            {scan.technologies.length ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {scan.technologies.map((t) => (
                  <li key={t.name} className={`${inset} p-3`}>
                    <div className="text-sm font-medium">{t.name} {t.version}</div>
                    <div className={`text-[11px] wrap-anywhere ${muted}`}>{t.category}, from {t.evidence}</div>
                  </li>
                ))}
              </ul>
            ) : <Empty>No technology could be identified from the page.</Empty>}
          </Card>
          <Card title="Open ports" aside={<span className={`text-xs ${muted}`}>Observed by Shodan</span>}>
            {scan.exposure ? <div className="flex flex-wrap gap-2">{scan.exposure.ports.map((p) => <Pill key={p}>{p}</Pill>)}</div> : <Empty>Shodan has no data for this address.</Empty>}
          </Card>
          <Card title="DNS records">
            {scan.dnsRecords.length ? (
              <ul className="max-h-80 overflow-y-auto space-y-1.5 scrollbar-themed">
                {scan.dnsRecords.map((r, i) => (
                  <li key={i} className={`${inset} px-3 py-2 flex gap-3 font-mono text-xs`}><span className="w-12 shrink-0 text-blue-700 dark:text-blue-300">{r.type}</span><span className="wrap-anywhere">{r.value}</span></li>
                ))}
              </ul>
            ) : <Empty>No records.</Empty>}
          </Card>
          <Card title={`Subdomains (${scan.subdomains.length})`} aside={scan.subdomains.length > 5 && (
            <input type="search" aria-label="Filter subdomains" placeholder="Filter" value={subSearch} onChange={(e) => setSubSearch(e.target.value)} className="px-3 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-xs" />
          )}>
            {scan.mode === "Quick Scan" ? <Empty>Subdomain discovery runs in the full audit.</Empty> : subdomains.length === 0 ? <Empty>None found.</Empty> : (
              <ul className="max-h-80 overflow-y-auto space-y-1.5 scrollbar-themed">
                {subdomains.map((s) => (
                  <li key={s} className={`${inset} px-3 py-2 flex justify-between gap-3 font-mono text-xs`}>
                    <span className="wrap-anywhere">{s}</span>
                    <button type="button" onClick={() => onRescan(s, "Quick Scan")} className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer" aria-label={`Scan ${s}`}>Scan</button>
                  </li>
                ))}
              </ul>
            )}
            {scan.inactiveSubdomains > 0 && <p className={`text-xs mt-2 ${muted}`}>{scan.inactiveSubdomains} more appear in certificates but no longer resolve.</p>}
          </Card>
        </div>
      )}

      {tab === "Evidence" && (
        <>
          <Card title="Check it yourself">
            <p className={`text-xs mb-3 ${muted}`}>Run these in a terminal and compare them with the report. Large sites can answer with different IP addresses each time.</p>
            <pre className={`${inset} p-4 overflow-x-auto font-mono text-xs leading-relaxed`}>{verifyCommands(scan)}</pre>
          </Card>
          <Card title="Scan log" aside={<span className={`text-xs ${muted}`}>Stages run at the same time</span>}>
            {scan.evidence ? (
              <ul className="font-mono text-xs space-y-1.5">
                {scan.evidence.log.map((e, i) => (
                  <li key={i} className="flex gap-3"><span className={`w-14 shrink-0 tabular-nums ${muted}`}>{(e.atMs / 1000).toFixed(2)}s</span><span className="w-20 shrink-0">{e.id}</span><span className={`wrap-anywhere ${muted}`}>{e.status === "running" ? "started" : e.status}: {e.detail}</span></li>
                ))}
              </ul>
            ) : <Empty>Re-scan this target to record its log.</Empty>}
          </Card>
          <Card title="Response headers received">
            {scan.evidence && Object.keys(scan.evidence.responseHeaders).length > 0 ? (
              <dl className="font-mono text-xs space-y-1.5">
                {Object.entries(scan.evidence.responseHeaders).map(([k, v]) => <div key={k} className="wrap-anywhere"><dt className="inline font-semibold">{k}: </dt><dd className={`inline ${muted}`}>{v}</dd></div>)}
              </dl>
            ) : <Empty>No response headers were recorded.</Empty>}
          </Card>
        </>
      )}

      {tab === "Threats" && (
        <>
          <Card title="Reputation sources">
            {scan.reputation.length ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {scan.reputation.map((r) => (
                  <li key={r.source} className={`${inset} p-3 flex items-start justify-between gap-3`}>
                    <div><div className="text-sm font-medium">{r.source}</div><div className={`text-xs ${muted}`}>{r.detail}</div></div>
                    <Pill className={r.verdict === "clean" ? tone.good : r.verdict === "malicious" ? tone.bad : r.verdict === "suspicious" ? tone.warn : tone.neutral}>{r.verdict}</Pill>
                  </li>
                ))}
              </ul>
            ) : <Empty>No reputation source covers this target.</Empty>}
          </Card>
          <Card title={`Possible vulnerabilities (${scan.cves.length})`}>
            {scan.cves.length ? (
              <ul className="space-y-2">
                {scan.cves.map((c) => (
                  <li key={`${c.id}-${c.component}`} className={`${inset} p-3`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">{c.id}<ExternalLink className="w-3 h-3" aria-hidden /></a>
                      <Pill className={c.severity === "CRITICAL" || c.severity === "HIGH" ? tone.bad : c.severity === "UNKNOWN" ? tone.neutral : tone.warn}>{c.severity}{c.cvss !== null && ` ${c.cvss}`}</Pill>
                      {c.knownExploited && <Pill className={tone.bad}>Known exploited</Pill>}
                      <span className={`text-[11px] ${muted}`}>{c.component}, via {c.source}</span>
                    </div>
                    <p className={`text-xs mt-1.5 line-clamp-3 ${muted}`}>{c.summary}</p>
                  </li>
                ))}
              </ul>
            ) : <Empty>None matched to the software this scan could identify.</Empty>}
          </Card>
          <Card title="Community threat reports" aside={<span className={`text-xs ${muted}`}>AlienVault OTX</span>}>
            {scan.threatPulses === null ? <Empty>OTX did not answer during this scan.</Empty> : scan.threatPulses.length === 0 ? <Empty>No reports mention this target.</Empty> : (
              <>
                <p className={`text-xs mb-3 ${muted}`}>Reports that mention this target. Popular legitimate sites are often mentioned too, so this does not affect the score.</p>
                <ul className="space-y-2">{scan.threatPulses.map((p) => (
                  <li key={p.id} className={`${inset} p-3`}>
                    <a href={`https://otx.alienvault.com/pulse/${encodeURIComponent(p.id)}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium hover:underline wrap-anywhere">{p.title}</a>
                    <div className={`text-[11px] ${muted}`}>{p.author}, {date(p.created)}</div>
                  </li>
                ))}</ul>
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
