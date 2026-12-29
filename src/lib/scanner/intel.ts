import dns, { Resolver } from "node:dns/promises";
import type { Check, CveItem, Exposure, NetworkInfo, ReputationSource, TechStackItem, ThreatPulse } from "@/lib/types";
import { fetchJson, HttpError, mapLimit } from "./net";
import { isWithin } from "./target";

/* ---------------------------------------------------------------- reputation */

type Answer = "resolved" | "blocked-ip" | "nxdomain" | "error";

async function askResolver(server: string, domain: string): Promise<Answer> {
  const resolver = new Resolver({ timeout: 2500, tries: 2 });
  resolver.setServers([server]);
  try {
    const ips = await resolver.resolve4(domain);
    return ips.every((ip) => ip === "0.0.0.0") ? "blocked-ip" : "resolved";
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND") return "nxdomain";
    return code === "ENODATA" ? "resolved" : "error";
  }
}

/**
 * Security DNS resolvers refuse to resolve domains on their threat feeds. A refusal only counts
 * when an unfiltered resolver answers for the same name at the same time.
 */
async function dnsFilterVerdicts(domain: string): Promise<ReputationSource[]> {
  const [reference, quad9, cloudflare, cleanbrowsing] = await Promise.all([
    askResolver("9.9.9.10", domain),
    askResolver("9.9.9.9", domain),
    askResolver("1.1.1.2", domain),
    askResolver("185.228.168.9", domain),
  ]);
  const verdict = (source: string, answer: Answer): ReputationSource => {
    if (reference !== "resolved" || answer === "error") {
      return { source, verdict: "unavailable", detail: "The resolver could not be compared for this name." };
    }
    return answer === "resolved"
      ? { source, verdict: "clean", detail: "Not on its malware and phishing block list." }
      : { source, verdict: "malicious", detail: "Blocked as malware or phishing." };
  };
  return [
    verdict("Quad9 threat blocking", quad9),
    verdict("Cloudflare malware blocking", cloudflare),
    verdict("CleanBrowsing security filter", cleanbrowsing),
  ];
}

async function droneBl(ip: string): Promise<ReputationSource> {
  const source = "DroneBL";
  try {
    await dns.resolve4(`${ip.split(".").reverse().join(".")}.dnsbl.dronebl.org`);
    return { source, verdict: "malicious", detail: "Listed as an abused or compromised host." };
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOTFOUND"
      ? { source, verdict: "clean", detail: "Not listed." }
      : { source, verdict: "unavailable", detail: "The block list did not answer." };
  }
}

async function virusTotal(target: string, isIp: boolean): Promise<ReputationSource | null> {
  const key = process.env.VIRUSTOTAL_API_KEY;
  if (!key) return null;
  const source = "VirusTotal";
  try {
    const data = await fetchJson<{ data: { attributes: { last_analysis_stats: Record<string, number> } } }>(
      `https://www.virustotal.com/api/v3/${isIp ? "ip_addresses" : "domains"}/${encodeURIComponent(target)}`,
      { headers: { "x-apikey": key } }
    );
    const s = data.data.attributes.last_analysis_stats;
    const total = Object.values(s).reduce((a, b) => a + b, 0);
    const bad = s.malicious ?? 0;
    const sus = s.suspicious ?? 0;
    return {
      source,
      // One or two engines out of ~90 is routinely a false positive.
      verdict: bad >= 3 ? "malicious" : bad + sus > 0 ? "suspicious" : "clean",
      detail: `${bad} malicious and ${sus} suspicious out of ${total} engines.`,
    };
  } catch (err) {
    return { source, verdict: "unavailable", detail: `The lookup failed (${(err as Error).message}).` };
  }
}

export async function inspectReputation(target: string, isIp: boolean): Promise<ReputationSource[]> {
  const [base, vt] = await Promise.all([
    isIp ? (target.includes(".") ? droneBl(target).then((r) => [r]) : Promise.resolve([])) : dnsFilterVerdicts(target),
    virusTotal(target, isIp),
  ]);
  return vt ? [...base, vt] : base;
}

export function reputationCheck(sources: ReputationSource[]): Check {
  const base = { id: "reputation", category: "security" as const, title: "Threat reputation", severity: "critical" as const };
  const answered = sources.filter((s) => s.verdict !== "unavailable");
  const bad = answered.filter((s) => s.verdict === "malicious");
  const sus = answered.filter((s) => s.verdict === "suspicious");
  if (answered.length === 0) return { ...base, status: "unknown", detail: "No reputation source answered for this target." };
  if (bad.length) return { ...base, status: "fail", detail: `Flagged by ${bad.map((s) => s.source).join(", ")}.`, fix: "Investigate the site for compromise, then request a review from each source." };
  if (sus.length) return { ...base, status: "warn", detail: `Suspicious according to ${sus.map((s) => s.source).join(", ")}.` };
  return { ...base, status: "pass", detail: `Clean in ${answered.length} of ${sources.length} sources checked.` };
}

/** Community reports that mention the target. Popular benign sites appear here too, so it is context, not a verdict. */
export async function inspectPulses(target: string, isIp: boolean): Promise<ThreatPulse[]> {
  const section = isIp ? (target.includes(":") ? "IPv6" : "IPv4") : "domain";
  const key = process.env.OTX_API_KEY;
  const data = await fetchJson<{
    pulse_info?: { pulses?: { id: string; name: string; created: string; tags?: string[]; author?: { username?: string } }[] };
  }>(`https://otx.alienvault.com/api/v1/indicators/${section}/${encodeURIComponent(target)}/general`, {
    timeoutMs: 12_000,
    headers: key ? { "X-OTX-API-KEY": key } : undefined,
  });
  return (data.pulse_info?.pulses ?? []).slice(0, 10).map((p) => ({
    id: p.id,
    title: p.name,
    author: p.author?.username ?? "Unknown",
    created: p.created.slice(0, 10),
    tags: (p.tags ?? []).slice(0, 5),
  }));
}

/* ------------------------------------------------------------------ exposure */

const RISKY_PORTS: Record<number, string> = {
  21: "FTP", 23: "Telnet", 135: "MSRPC", 139: "NetBIOS", 445: "SMB", 1433: "SQL Server", 2375: "Docker API",
  3306: "MySQL", 3389: "Remote Desktop", 5432: "PostgreSQL", 5900: "VNC", 5984: "CouchDB", 6379: "Redis",
  9200: "Elasticsearch", 11211: "Memcached", 27017: "MongoDB",
};

export const PORT_NAMES: Record<number, string> = {
  ...RISKY_PORTS, 22: "SSH", 25: "SMTP", 53: "DNS", 80: "HTTP", 110: "POP3", 143: "IMAP", 443: "HTTPS",
  465: "SMTPS", 587: "SMTP submission", 993: "IMAPS", 995: "POP3S", 8080: "HTTP alt", 8443: "HTTPS alt",
};

const SHARED_EDGE = /cloudflare|akamai(?!-linode)|fastly|vercel|incapsula|imperva|sucuri|bunny|edgecast|netlify|github/i;

export interface ExposureReport {
  exposure: Exposure;
  cves: CveItem[];
  totalCves: number;
}

const MAX_CVES = 25;

/** Passive: reads what Shodan has already observed on this address. No ports are probed. */
export async function inspectExposure(ip: string): Promise<ExposureReport | null> {
  let data: Exposure & { vulns: string[] };
  try {
    data = await fetchJson(`https://internetdb.shodan.io/${ip}`);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  }
  const byNewest = [...data.vulns].sort((a, b) => {
    const [, ay, an] = a.split("-").map(Number);
    const [, by, bn] = b.split("-").map(Number);
    return by - ay || bn - an;
  });
  const cves = await mapLimit(byNewest.slice(0, MAX_CVES), 8, async (id): Promise<CveItem> => {
    const base = { id, component: "Server software", source: "Shodan InternetDB" as const, url: `https://nvd.nist.gov/vuln/detail/${id}` };
    try {
      const d = await fetchJson<{ summary: string; cvss: number | null; cvss_v3?: number | null; kev?: boolean; published_time?: string }>(
        `https://cvedb.shodan.io/cve/${id}`, { timeoutMs: 6000 }
      );
      const cvss = d.cvss_v3 ?? d.cvss ?? null;
      return { ...base, cvss, severity: severityFromCvss(cvss), summary: d.summary, published: d.published_time?.slice(0, 10) ?? null, knownExploited: Boolean(d.kev) };
    } catch {
      return { ...base, cvss: null, severity: "UNKNOWN", summary: "Details could not be loaded.", published: null, knownExploited: false };
    }
  });
  return {
    exposure: { ports: data.ports, hostnames: data.hostnames, cpes: data.cpes, tags: data.tags },
    cves,
    totalCves: data.vulns.length,
  };
}

export function severityFromCvss(cvss: number | null): CveItem["severity"] {
  if (cvss === null) return "UNKNOWN";
  return cvss >= 9 ? "CRITICAL" : cvss >= 7 ? "HIGH" : cvss >= 4 ? "MEDIUM" : "LOW";
}

export function exposureChecks(report: ExposureReport | null, network: NetworkInfo): Check[] {
  if (!report) {
    return [{ id: "ports", category: "security", title: "Exposed services", severity: "high", status: "unknown", detail: "Shodan has no observations for this address." }];
  }
  const shared = report.exposure.tags.includes("cdn") || SHARED_EDGE.test(network.asnName ?? "");
  const note = shared ? " This address is on a shared CDN or hosting edge, so it may not be this site's own server." : "";
  const risky = report.exposure.ports.filter((p) => RISKY_PORTS[p]);
  const checks: Check[] = [
    risky.length === 0
      ? { id: "ports", category: "security", title: "Exposed services", severity: "high", status: "pass", detail: `No database or remote-admin ports seen. Open: ${report.exposure.ports.join(", ") || "none"}.` }
      : { id: "ports", category: "security", title: "Exposed services", severity: "high", status: shared ? "info" : "fail", detail: `Reachable from the internet: ${risky.map((p) => `${RISKY_PORTS[p]} (${p})`).join(", ")}.${note}`, fix: "Restrict these ports to a VPN or an allow list." },
  ];
  if (report.totalCves > 0) {
    const kev = report.cves.filter((c) => c.knownExploited).length;
    const serious = report.cves.some((c) => (c.cvss ?? 0) >= 7);
    checks.push({
      id: "server-cves", category: "security", title: "Known server vulnerabilities",
      severity: "high", status: shared ? "info" : serious || kev ? "fail" : "warn",
      detail: `${report.totalCves} possible CVEs matched from the software version the server announces${kev ? `, ${kev} known to be exploited` : ""}. Distributions often patch without changing the version, so confirm before acting.${note}`,
      fix: "Update the server software and stop announcing its version.",
    });
  } else {
    checks.push({ id: "server-cves", category: "security", title: "Known server vulnerabilities", severity: "high", status: "pass", detail: "No CVEs matched to the software visible on this address." });
  }
  return checks;
}

/* ------------------------------------------------------------ library CVEs */

const NPM_NAMES: Record<string, string> = {
  jQuery: "jquery", "jQuery UI": "jquery-ui", "jQuery Migrate": "jquery-migrate", Bootstrap: "bootstrap",
  AngularJS: "angular", "Vue.js": "vue", Lodash: "lodash", "Moment.js": "moment", Handlebars: "handlebars",
  Axios: "axios", DOMPurify: "dompurify", "Next.js": "next", Swiper: "swiper",
};

export async function inspectLibraries(tech: TechStackItem[]): Promise<{ checked: number; failed: number; cves: CveItem[] }> {
  const libs = tech.filter((t) => t.version && NPM_NAMES[t.name]);
  let failed = 0;
  const found = await mapLimit(libs, 4, async (lib) => {
    try {
      const data = await fetchJson<{
        vulns?: { id: string; summary?: string; details?: string; aliases?: string[]; published?: string; database_specific?: { severity?: string } }[];
      }>("https://api.osv.dev/v1/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ package: { name: NPM_NAMES[lib.name], ecosystem: "npm" }, version: lib.version }),
      });
      return (data.vulns ?? []).map((v): CveItem => {
        const raw = v.database_specific?.severity?.toUpperCase();
        const severity = raw === "MODERATE" ? "MEDIUM" : raw === "LOW" || raw === "HIGH" || raw === "CRITICAL" ? raw : "UNKNOWN";
        return {
          id: v.aliases?.find((a) => a.startsWith("CVE-")) ?? v.id,
          severity, cvss: null,
          summary: v.summary ?? v.details?.slice(0, 200) ?? "No summary provided.",
          component: `${lib.name} ${lib.version}`,
          published: v.published?.slice(0, 10) ?? null,
          knownExploited: false, source: "OSV", url: `https://osv.dev/vulnerability/${v.id}`,
        };
      });
    } catch {
      failed++;
      return [];
    }
  });
  const unique = new Map(found.flat().map((c) => [`${c.id}:${c.component}`, c]));
  return { checked: libs.length - failed, failed, cves: [...unique.values()] };
}

export function libraryCheck(report: { checked: number; failed: number; cves: CveItem[] }): Check {
  const base = { id: "library-cves", category: "security" as const, title: "Vulnerable JavaScript libraries" };
  if (report.cves.length > 0) {
    const serious = report.cves.some((c) => c.severity === "HIGH" || c.severity === "CRITICAL");
    return { ...base, severity: serious ? "high" : "medium", status: "fail", detail: `${report.cves.length} advisories affect ${[...new Set(report.cves.map((c) => c.component))].join(", ")}.`, fix: "Upgrade these libraries to a patched release." };
  }
  if (report.checked === 0) {
    return { ...base, severity: "medium", status: "unknown", detail: report.failed ? "The advisory database did not answer." : "No library versions were visible in the page source." };
  }
  return { ...base, severity: "medium", status: "pass", detail: `${report.checked} identified ${report.checked === 1 ? "library has" : "libraries have"} no known advisories.` };
}

/* --------------------------------------------------------------- subdomains */

export interface SubdomainReport {
  live: string[];
  inactive: number;
  sources: number;
}

const MAX_SUBDOMAINS = 150;

export async function inspectSubdomains(domain: string, sans: string[]): Promise<SubdomainReport> {
  const sources = await Promise.allSettled([
    fetchJson<{ dns_names: string[] }[]>(
      `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names`,
      { timeoutMs: 12_000 }
    ).then((rows) => rows.flatMap((r) => r.dns_names)),
    fetchJson<{ name_value: string }[]>(
      `https://crt.sh/?q=${encodeURIComponent(domain)}&output=json&exclude=expired`,
      { timeoutMs: 12_000 }
    ).then((rows) => rows.flatMap((r) => r.name_value.split("\n"))),
  ]);
  const names = new Set<string>();
  for (const name of [...sans, ...sources.flatMap((s) => (s.status === "fulfilled" ? s.value : []))]) {
    const clean = name.toLowerCase().replace(/^\*\./, "");
    if (clean !== domain && isWithin(clean, domain) && !clean.includes("@")) names.add(clean);
  }
  const candidates = [...names].sort().slice(0, MAX_SUBDOMAINS);
  const resolved = await mapLimit(candidates, 20, (name) =>
    dns.resolve4(name).then(() => true, () => dns.resolve6(name).then(() => true, () => false))
  );
  return {
    live: candidates.filter((_, i) => resolved[i]),
    inactive: resolved.filter((ok) => !ok).length,
    sources: sources.filter((s) => s.status === "fulfilled").length,
  };
}
