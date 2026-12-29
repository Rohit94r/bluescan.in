import type { Check, Lighthouse, NetworkInfo, ScanMode, ScanResult, SeoReport, StageEvent, StageId, StageStatus } from "@/lib/types";
import { inspectBlog } from "./blog";
import { inspectDns, inspectMailAndZone, inspectNetwork, inspectRegistration } from "./dns";
import {
  exposureChecks, inspectExposure, inspectLibraries, inspectPulses, inspectReputation, inspectSubdomains, libraryCheck, reputationCheck,
} from "./intel";
import { fetchJson, fetchPage } from "./net";
import { overall } from "./score";
import { analyzePage, crawl, fetchRobots, fetchSitemap, seoChecks } from "./seo";
import { ScanInputError } from "./target";
import { inspectTls, tlsChecks } from "./tls";
import { blockedReason, detectTech, headerChecks, pageSafetyChecks, redirectCheck } from "./web";

const DEADLINE_MS = 50_000;
const message = (err: unknown) => (err instanceof Error ? err.message : "unknown error");

async function runLighthouse(url: string): Promise<Lighthouse> {
  const query = new URLSearchParams({ url, strategy: "mobile", key: process.env.PAGESPEED_API_KEY! });
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) query.append("category", c);
  const data = await fetchJson<{
    lighthouseResult: { categories: Record<string, { score: number | null } | undefined>; audits: Record<string, { displayValue?: string } | undefined> };
  }>(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${query}`, { timeoutMs: DEADLINE_MS - 3000 });
  const { categories, audits } = data.lighthouseResult;
  const score = (id: string) => {
    const s = categories[id]?.score;
    return typeof s === "number" ? Math.round(s * 100) : null;
  };
  const value = (id: string) => audits[id]?.displayValue ?? null;
  return {
    performance: score("performance"), accessibility: score("accessibility"), bestPractices: score("best-practices"), seo: score("seo"),
    lcp: value("largest-contentful-paint"), cls: value("cumulative-layout-shift"), tbt: value("total-blocking-time"),
  };
}

export async function runScan(
  { target, isIp }: { target: string; isIp: boolean },
  mode: ScanMode,
  emit: (event: StageEvent) => void,
  clientSignal: AbortSignal
): Promise<ScanResult> {
  const started = Date.now();
  const full = mode === "Full Vendor Audit";
  const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(DEADLINE_MS)]);
  const checks: Check[] = [];
  const notices: string[] = [];

  const log: StageEvent[] = [];
  const report = (id: StageId, status: StageStatus, detail: string) => {
    const event: StageEvent = { type: "stage", id, status, detail, atMs: Date.now() - started };
    log.push(event);
    emit(event);
  };
  /** Run one stage; a failure becomes a visible notice rather than a silent gap. */
  async function stage<T>(id: StageId, label: string, running: string, fn: () => Promise<T>, done: (v: T) => string): Promise<T | null> {
    report(id, "running", running);
    try {
      const value = await fn();
      report(id, "done", done(value));
      return value;
    } catch (err) {
      if (err instanceof ScanInputError) throw err;
      report(id, "failed", message(err));
      notices.push(`${label} could not be completed: ${message(err)}.`);
      return null;
    }
  }
  const skip = (id: StageId, why: string) => report(id, "skipped", why);

  const dnsReport = isIp
    ? { records: [], ips: [target] }
    : await stage("dns", "DNS lookup", `Resolving ${target}`, () => inspectDns(target), (d) => `${d.records.length} records, ${d.ips.length} addresses`);
  if (isIp) skip("dns", "Not needed for an IP address");
  if (!dnsReport) throw new Error("DNS lookup failed. Try again in a moment.");
  const ip = dnsReport.ips.find((a) => a.includes(".")) ?? dnsReport.ips[0] ?? null;
  const urlHost = target.includes(":") ? `[${target}]` : target;

  const zone = isIp ? Promise.resolve([]) : inspectMailAndZone(target);
  const registration = isIp ? Promise.resolve(null) : inspectRegistration(target).catch(() => {
    notices.push("Domain registration data was not available from the registry.");
    return null;
  });

  let tlsError: string | null = null;
  const tls = ip
    ? stage("tls", "TLS inspection", `Handshake with ${target}:443`, () => inspectTls(target, full).catch((err) => {
        tlsError = message(err);
        throw err;
      }), (s) => `${s.protocol}, issued by ${s.issuer}, ${s.valid ? "trusted" : "not trusted"}`)
    : null;

  const web = ip
    ? stage("http", "Page request", `GET https://${urlHost}/`, async () => {
        const [https, http] = await Promise.all([
          fetchPage(`https://${urlHost}/`, { signal }).catch((err: unknown) => err),
          fetchPage(`http://${urlHost}/`, { signal }).then((p) => p, (err: NodeJS.ErrnoException) => (err.code === "ECONNREFUSED" ? ("refused" as const) : null)),
        ]);
        const page = https instanceof Error ? (http === "refused" ? null : http) : (https as Awaited<ReturnType<typeof fetchPage>>);
        if (!page) throw https;
        return { page, http };
      }, ({ page }) => `HTTP ${page.status} from ${page.url} in ${page.timeMs} ms`)
    : null;

  const network = ip
    ? stage("network", "Network ownership", `Looking up the owner of ${ip}`, () => inspectNetwork(ip), (n) => `${n.asn} ${n.asnName ?? ""}`)
    : null;

  const reputation = stage("reputation", "Threat reputation", "Asking threat-intelligence sources", async () => {
    const [sources, pulses] = await Promise.all([
      inspectReputation(target, isIp),
      inspectPulses(target, isIp).catch(() => {
        notices.push("AlienVault OTX did not answer, so community threat reports are missing.");
        return null;
      }),
    ]);
    return { sources, pulses };
  }, ({ sources }) => {
    const answered = sources.filter((s) => s.verdict !== "unavailable");
    const flagged = answered.filter((s) => s.verdict !== "clean").length;
    return `${answered.length} sources answered, ${flagged} flagged`;
  });

  const exposure = ip
    ? stage("exposure", "Exposed service lookup", `Reading Shodan observations for ${ip}`, () => inspectExposure(ip), (e) =>
        e ? `${e.exposure.ports.length} open ports, ${e.totalCves} possible CVEs` : "No observations for this address")
    : null;

  const subdomains = !isIp && full
    ? stage("subdomains", "Subdomain discovery", "Searching certificate transparency logs", async () => {
        const result = await inspectSubdomains(target, (await tls)?.sans ?? []);
        if (result.sources === 0) throw new Error("no certificate log answered");
        return result;
      }, (s) => `${s.live.length} live, ${s.inactive} no longer resolve`)
    : null;
  if (!subdomains) skip("subdomains", isIp ? "Not applicable to an IP address" : "Runs in Full Vendor Audit");

  let lighthouse: Promise<Lighthouse | null> | null = null;
  if (!full) skip("lighthouse", "Runs in Full Vendor Audit");
  else if (!process.env.PAGESPEED_API_KEY) {
    skip("lighthouse", "Needs PAGESPEED_API_KEY");
    notices.push("Lighthouse scores were not measured because no PageSpeed API key is configured.");
  } else if (ip) {
    lighthouse = stage("lighthouse", "Lighthouse", "Running Lighthouse on mobile", () => runLighthouse(`https://${urlHost}/`), (l) => `Performance ${l.performance ?? "n/a"}`);
  } else skip("lighthouse", "No web server");

  if (!ip) {
    for (const id of ["tls", "http", "network", "exposure"] as const) skip(id, "No public address");
    notices.push("This domain has no public address, so only DNS and reputation were checked.");
  }

  const webResult = await web;
  const page = webResult?.page ?? null;
  const blocked = page ? blockedReason(page) : null;
  let seo: SeoReport | null = null;
  let blog: ScanResult["blog"] = null;
  let trackers: string[] = [];
  const technologies = page ? detectTech(page) : [];
  const pageChecks: Check[] = [];
  let libraryCves: ScanResult["cves"] = [];

  if (page && !blocked) {
    pageChecks.push(redirectCheck(webResult!.http), ...headerChecks(page));
    const safety = pageSafetyChecks(page);
    pageChecks.push(...safety.checks);
    trackers = safety.trackers;
    if (webResult && !page.url.startsWith("https://")) notices.push("HTTPS did not respond, so the plain HTTP page was audited.");

    const home = analyzePage(page);
    if (home.report.wordCount < 50 && home.scripts > 3) {
      notices.push("The homepage source has very little text and probably renders with JavaScript. SEO and content results describe the raw HTML only.");
    }
    const origin = new URL(page.url).origin;
    const libraries = inspectLibraries(technologies);
    const discovery = (async () => {
      const robots = await fetchRobots(origin, signal);
      return { robots, sitemap: await fetchSitemap(origin, robots, signal) };
    })();

    const [seoResult, blogResult, libs] = await Promise.all([
      stage("seo", "SEO audit", `Auditing ${page.url}`, async () => {
        const { robots, sitemap } = await discovery;
        const crawled = full ? await crawl(home, sitemap.entries, robots, 40, signal) : { pages: [], broken: [], unanswered: 0 };
        if (crawled.unanswered) notices.push(`${crawled.unanswered} inner pages did not answer in time and were not audited.`);
        const value: SeoReport = {
          home: home.report, robotsTxt: robots?.found ?? false, sitemapUrl: sitemap.url,
          sitemapUrlCount: sitemap.entries.length, pages: crawled.pages, brokenLinks: crawled.broken,
        };
        return { value, checks: seoChecks(home, value, robots) };
      }, (s) => `${1 + s.value.pages.length} pages audited, ${s.checks.filter((c) => c.status === "fail").length} problems`),
      stage("blog", "Blog audit", "Looking for a blog and feed", async () => {
        const { robots, sitemap } = await discovery;
        return inspectBlog(home, page.body, sitemap.entries, robots, full ? 5 : 2, signal);
      }, (b) => (b.report.url || b.report.feedUrl ? `${b.report.posts.length} posts found, ${b.report.audited.length} audited` : "No blog found")),
      libraries,
    ]);
    if (seoResult) {
      seo = seoResult.value;
      pageChecks.push(...seoResult.checks);
    }
    if (blogResult) {
      blog = blogResult.report;
      pageChecks.push(...blogResult.checks);
    }
    pageChecks.push(libraryCheck(libs));
    libraryCves = libs.cves;
  } else {
    const why = blocked ? `Skipped: ${blocked}` : "No page to audit";
    skip("seo", why);
    skip("blog", why);
    if (blocked) notices.push(`Headers, privacy, SEO and content were not graded because ${blocked}.`);
  }

  const [zoneChecks, reg, ssl, net, rep, exp, subs, psi] = await Promise.all([
    zone, registration, tls, network, reputation, exposure, subdomains, lighthouse,
  ]);
  clientSignal.throwIfAborted();

  const networkInfo: NetworkInfo = net ?? { asn: null, asnName: null, prefix: null, country: null };
  if (ip) checks.push(...tlsChecks(ssl, tlsError));
  if (rep) checks.push(reputationCheck(rep.sources));
  // `exposure` resolves to null both for "no data" and for a failure; the notice covers the failure.
  if (ip) checks.push(...exposureChecks(exp, networkInfo));
  checks.push(...pageChecks, ...zoneChecks);
  if (reg?.expires) {
    const days = Math.floor((Date.parse(reg.expires) - Date.now()) / 86_400_000);
    checks.push({
      id: "domain-expiry", category: "security", title: "Domain registration", severity: "medium",
      status: days >= 30 ? "pass" : days >= 7 ? "warn" : "fail", detail: `${reg.domain} expires in ${days} days (${reg.expires.slice(0, 10)}).`,
      fix: days >= 30 ? undefined : "Renew the domain and turn on auto-renew.",
    });
  }
  if (exp && exp.totalCves > exp.cves.length) notices.push(`${exp.totalCves} possible server CVEs matched; the newest ${exp.cves.length} are listed.`);

  return {
    id: crypto.randomUUID(),
    target, isIp, mode,
    timestamp: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    pinned: false,
    ...overall(checks, page !== null || ssl !== null),
    checks,
    ipAddress: ip ?? "None",
    network: networkInfo,
    registration: reg,
    finalUrl: page?.url ?? null,
    httpStatus: page?.status ?? null,
    responseTimeMs: page?.timeMs ?? null,
    pageTitle: seo?.home.title ?? null,
    dnsRecords: dnsReport.records,
    ssl,
    technologies, trackers,
    subdomains: subs?.live ?? [],
    inactiveSubdomains: subs?.inactive ?? 0,
    exposure: exp?.exposure ?? null,
    reputation: rep?.sources ?? [],
    threatPulses: rep?.pulses ?? null,
    cves: [...libraryCves, ...(exp?.cves ?? [])].sort((a, b) => Number(b.knownExploited) - Number(a.knownExploited) || rank(b.severity) - rank(a.severity) || (b.cvss ?? 0) - (a.cvss ?? 0)),
    seo, blog, lighthouse: psi, notices,
    evidence: { responseHeaders: Object.fromEntries(Object.entries(page?.headers ?? {}).filter(([k]) => k !== "set-cookie").map(([k, v]) => [k, v.slice(0, 1000)])), log },
  };
}

const rank = (s: string) => ["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"].indexOf(s);
