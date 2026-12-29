import * as cheerio from "cheerio";
import type { Check, PageReport, SeoReport } from "@/lib/types";
import { fetchPage, mapLimit, type FetchedPage } from "./net";

const strip = (host: string) => host.replace(/^www\./, "");
export const sameSite = (a: string, b: string) => strip(new URL(a).hostname) === strip(new URL(b).hostname);

function schemaTypesOf(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) return node.forEach((n) => schemaTypesOf(n, out));
  if (!node || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  for (const t of [obj["@type"]].flat()) if (typeof t === "string") out.add(t);
  for (const value of Object.values(obj)) schemaTypesOf(value, out);
}

export interface PageAnalysis {
  report: PageReport;
  links: string[];
  lang: boolean;
  viewport: boolean;
  openGraph: string[];
  invalidSchema: number;
  scripts: number;
  hasAuthor: boolean;
  hasDate: boolean;
}

export function analyzePage(page: Pick<FetchedPage, "url" | "status" | "headers" | "body">): PageAnalysis {
  const $ = cheerio.load(page.body);
  const clean = (s: string | undefined) => s?.replace(/\s+/g, " ").trim() || null;
  const title = clean($("head > title").first().text()) ?? clean($("title").first().text());
  const description = clean($('meta[name="description" i]').attr("content"));
  const robots = `${$('meta[name="robots" i], meta[name="googlebot" i]').toArray().map((el) => $(el).attr("content")).join(",")},${page.headers["x-robots-tag"] ?? ""}`;
  const base = new URL($("base[href]").attr("href") ?? page.url, page.url).href;

  const schema = new Set<string>();
  let invalidSchema = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      schemaTypesOf(JSON.parse($(el).text()), schema);
    } catch {
      invalidSchema++;
    }
  });
  const links = new Set<string>();
  $("a[href]").each((_, el) => {
    try {
      const url = new URL($(el).attr("href")!, base);
      url.hash = "";
      if (url.protocol === "https:" || url.protocol === "http:") links.add(url.href);
    } catch {}
  });
  const images = $("img").toArray();
  const missingAlt = images.filter((el) => $(el).attr("alt") === undefined).length;
  const h1Count = $("h1").length;
  const canonical = $('link[rel="canonical" i]').attr("href");
  const hasAuthor = /"author"/.test(page.body) || $('meta[name="author" i], meta[property="article:author"], [rel="author"], [itemprop="author"]').length > 0;
  const hasDate = /"datePublished"/.test(page.body) || $('meta[property="article:published_time"], time[datetime]').length > 0;
  const openGraph = ["og:title", "og:description", "og:image"].filter((p) => $(`meta[property="${p}"]`).attr("content"));
  const lang = Boolean($("html").attr("lang")?.trim());
  const viewport = $('meta[name="viewport" i]').length > 0;
  const scripts = $("script").length;

  const body = $("body").clone();
  body.find("script, style, noscript, template, svg").remove();
  // Block elements often have no whitespace between them in minified HTML.
  body.find("*").append(" ");
  const text = body.text();
  // Scripts such as Chinese and Japanese do not separate words with spaces.
  const cjk = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  const wordCount = (text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu) ?? []).length + Math.round(cjk / 2);

  const report: PageReport = {
    url: page.url, status: page.status,
    title, titleLength: title?.length ?? 0,
    description, descriptionLength: description?.length ?? 0,
    h1Count, wordCount, images: images.length, imagesMissingAlt: missingAlt,
    canonical: canonical ? URL.parse(canonical, base)?.href ?? canonical : null,
    noindex: /\b(noindex|none)\b/i.test(robots),
    schemaTypes: [...schema], issues: [],
  };
  if (!title) report.issues.push("Missing title");
  if (!description) report.issues.push("Missing meta description");
  if (h1Count === 0) report.issues.push("Missing H1");
  if (report.noindex) report.issues.push("Blocked from search (noindex)");
  if (missingAlt) report.issues.push(`${missingAlt} images without alt text`);
  if (invalidSchema) report.issues.push("Invalid structured data");
  return { report, links: [...links], lang, viewport, openGraph, invalidSchema, scripts, hasAuthor, hasDate };
}

/* -------------------------------------------------------------- robots.txt */

export interface Robots {
  found: boolean;
  sitemaps: string[];
  allows: (path: string) => boolean;
}

export function parseRobots(text: string | null): Robots {
  const rules: { allow: boolean; pattern: string }[] = [];
  const sitemaps: string[] = [];
  let agents: string[] = [];
  let readingAgents = false;
  for (const line of (text ?? "").split(/\r?\n/)) {
    const m = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const [key, value] = [m[1].toLowerCase(), m[2]];
    if (key === "sitemap") sitemaps.push(value);
    else if (key === "user-agent") {
      if (!readingAgents) agents = [];
      agents.push(value);
      readingAgents = true;
    } else {
      readingAgents = false;
      if ((key === "allow" || key === "disallow") && value && agents.includes("*")) rules.push({ allow: key === "allow", pattern: value });
    }
  }
  const matches = (pattern: string, path: string) => {
    const end = pattern.endsWith("$");
    const source = (end ? pattern.slice(0, -1) : pattern).split(/\*+/).map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${source}${end ? "$" : ""}`).test(path);
  };
  return {
    found: text !== null,
    sitemaps,
    allows: (path) => {
      const hit = rules.filter((r) => matches(r.pattern, path)).sort((a, b) => b.pattern.length - a.pattern.length || Number(b.allow) - Number(a.allow))[0];
      return hit ? hit.allow : true;
    },
  };
}

export async function fetchRobots(origin: string, signal: AbortSignal): Promise<Robots | null> {
  try {
    const page = await fetchPage(`${origin}/robots.txt`, { signal, timeoutMs: 7000 });
    if (page.status >= 500 || page.status === 429 || page.status === 403) return null;
    const isText = page.status === 200 && !/^\s*</.test(page.body);
    return parseRobots(isText ? page.body : null);
  } catch {
    return null;
  }
}

/* ----------------------------------------------------------------- sitemap */

export interface SitemapEntry {
  url: string;
  lastmod: string | null;
}

export function parseSitemap(xml: string): { entries: SitemapEntry[]; children: string[] } | null {
  const $ = cheerio.load(xml, { xml: true });
  if ($("urlset").length === 0 && $("sitemapindex").length === 0) return null;
  return {
    entries: $("urlset > url").toArray().map((el) => ({
      url: $(el).children("loc").text().trim(),
      lastmod: $(el).children("lastmod").text().trim() || null,
    })).filter((e) => URL.canParse(e.url)),
    children: $("sitemapindex > sitemap").toArray().map((el) => $(el).children("loc").text().trim()).filter((u) => URL.canParse(u)),
  };
}

export async function fetchSitemap(origin: string, robots: Robots | null, signal: AbortSignal): Promise<{ url: string | null; entries: SitemapEntry[]; partial: boolean }> {
  const candidates = [...(robots?.sitemaps ?? []).filter((u) => URL.canParse(u)), `${origin}/sitemap.xml`];
  const load = async (url: string) => {
    try {
      const page = await fetchPage(url, { signal, timeoutMs: 8000 });
      return page.status === 200 ? parseSitemap(page.body) : null;
    } catch {
      return null;
    }
  };
  for (const url of [...new Set(candidates)].slice(0, 3)) {
    const root = await load(url);
    if (!root) continue;
    // Post sitemaps are the useful ones for the blog audit, so they are read first.
    const children = [...root.children].sort((a, b) => Number(/post|blog|news|article/i.test(b)) - Number(/post|blog|news|article/i.test(a)));
    const loaded = await mapLimit(children.slice(0, 4), 4, load);
    return { url, entries: [...root.entries, ...loaded.flatMap((c) => c?.entries ?? [])], partial: children.length > 4 };
  }
  return { url: null, entries: [], partial: false };
}

/* ------------------------------------------------------------------- crawl */

export interface CrawlResult {
  pages: PageReport[];
  broken: { url: string; status: number }[];
  /** Pages that timed out or refused the connection, so they were not audited. */
  unanswered: number;
}

export async function crawl(home: PageAnalysis, sitemap: SitemapEntry[], robots: Robots | null, limit: number, signal: AbortSignal): Promise<CrawlResult> {
  const homeUrl = home.report.url;
  const queue = [...new Set([...home.links, ...sitemap.map((e) => e.url)])]
    .filter((u) => sameSite(u, homeUrl) && u !== homeUrl)
    .filter((u) => !/\.(pdf|zip|jpe?g|png|gif|webp|svg|mp4|mp3|xml|json|css|js|docx?|xlsx?|dmg|exe)$/i.test(new URL(u).pathname))
    // Following these could change state or only reach a login form.
    .filter((u) => !/\/(logout|signout|login|signin|cart|checkout|wp-admin)\b|[?&](add-to-cart|action)=/i.test(u))
    .filter((u) => robots?.allows(new URL(u).pathname + new URL(u).search) ?? true)
    .slice(0, limit);
  const results = await mapLimit(queue, 5, (url) => fetchPage(url, { signal, timeoutMs: 8000 }).then((page) => ({ url, page }), () => null));
  const pages: PageReport[] = [];
  const broken: CrawlResult["broken"] = [];
  for (const r of results) {
    if (!r) continue;
    if (r.page.status === 404 || r.page.status === 410 || (r.page.status >= 500 && r.page.status !== 503)) broken.push({ url: r.url, status: r.page.status });
    else if (r.page.status === 200 && /html/i.test(r.page.headers["content-type"] ?? "") && sameSite(r.page.url, homeUrl)) pages.push(analyzePage(r.page).report);
  }
  return { pages: [...new Map(pages.map((p) => [p.url, p])).values()], broken, unanswered: results.filter((r) => r === null).length };
}

/* ------------------------------------------------------------------ checks */

export function seoChecks(home: PageAnalysis, seo: SeoReport, robots: Robots | null): Check[] {
  const p = home.report;
  const c = (id: string, title: string, severity: Check["severity"], status: Check["status"], detail: string, fix?: string): Check =>
    ({ id, category: "seo", title, severity, status, detail, fix: status === "pass" ? undefined : fix });
  const checks: Check[] = [
    c("indexable", "Homepage can be indexed", "critical", p.noindex ? "fail" : "pass", p.noindex ? "A noindex directive hides the homepage from search." : "No noindex directive.", "Remove noindex from the robots meta tag or X-Robots-Tag header."),
    c("title", "Page title", "high", !p.title ? "fail" : p.titleLength < 15 || p.titleLength > 65 ? "warn" : "pass", p.title ? `"${p.title.slice(0, 120)}" (${p.titleLength} characters)` : "Missing.", "Write a unique title of about 15 to 60 characters."),
    c("description", "Meta description", "medium", !p.description ? "fail" : p.descriptionLength < 50 || p.descriptionLength > 170 ? "warn" : "pass", p.description ? `${p.descriptionLength} characters.` : "Missing.", "Write a summary of about 70 to 160 characters."),
    c("h1", "Main heading", "medium", p.h1Count === 0 ? "fail" : p.h1Count > 1 ? "warn" : "pass", `${p.h1Count} H1 ${p.h1Count === 1 ? "heading" : "headings"}.`, "Use one H1 that says what the page is about."),
    c("canonical", "Canonical URL", "medium", p.canonical ? "pass" : "warn", p.canonical ?? "Not set.", "Add a canonical link to the preferred URL."),
    c("viewport", "Mobile viewport", "high", home.viewport ? "pass" : "fail", home.viewport ? "Set." : "Missing, so phones render the desktop layout.", 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.'),
    c("lang", "Page language", "low", home.lang ? "pass" : "warn", home.lang ? "Set." : "The html element has no lang attribute.", 'Add a lang attribute, for example <html lang="en">.'),
    c("social", "Social sharing tags", "low", home.openGraph.length === 3 ? "pass" : "warn", home.openGraph.length === 3 ? "Open Graph title, description and image are set." : `${home.openGraph.length} of 3 Open Graph tags set.`, "Add og:title, og:description and og:image."),
    c("schema", "Structured data", "low", home.invalidSchema ? "fail" : p.schemaTypes.length ? "pass" : "warn", home.invalidSchema ? `${home.invalidSchema} JSON-LD blocks are not valid JSON.` : p.schemaTypes.length ? p.schemaTypes.slice(0, 8).join(", ") : "No JSON-LD found.", "Add valid JSON-LD such as Organization or WebSite."),
    robots
      ? c("robots", "robots.txt", "medium", !robots.allows("/") ? "fail" : robots.found ? "pass" : "warn", !robots.allows("/") ? "Blocks all crawlers from the homepage." : robots.found ? "Found, and it allows the homepage." : "Not found.", "Publish a robots.txt that allows public pages and links the sitemap.")
      : c("robots", "robots.txt", "medium", "unknown", "robots.txt could not be fetched."),
    c("sitemap", "XML sitemap", "medium", seo.sitemapUrl ? "pass" : "warn", seo.sitemapUrl ? `${seo.sitemapUrl} (${seo.sitemapUrlCount} URLs read)` : "Not found in robots.txt or at /sitemap.xml.", "Publish a sitemap and list it in robots.txt."),
  ];
  if (p.images > 0) checks.push(c("alt", "Image alt text", "medium", p.imagesMissingAlt === 0 ? "pass" : p.imagesMissingAlt / p.images > 0.3 ? "fail" : "warn", `${p.images - p.imagesMissingAlt} of ${p.images} images have an alt attribute.`, 'Describe each image; use alt="" for decoration.'));
  if (seo.pages.length > 0) {
    const all = [p, ...seo.pages].filter((x) => !x.noindex);
    const count = (key: "title" | "description") => {
      const seen = new Map<string, number>();
      for (const x of all) if (x[key]) seen.set(x[key], (seen.get(x[key]) ?? 0) + 1);
      return [...seen.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0);
    };
    const [titles, descriptions] = [count("title"), count("description")];
    checks.push(c("duplicates", "Unique titles and descriptions", "medium", titles ? "fail" : descriptions ? "warn" : "pass", titles || descriptions ? `${titles} pages share a title and ${descriptions} share a description.` : `Unique across ${all.length} pages.`, "Give every page its own title and description."));
    const missing = all.filter((x) => !x.title || !x.description || x.h1Count === 0).length;
    checks.push(c("inner-pages", "Inner page basics", "medium", missing === 0 ? "pass" : missing / all.length > 0.3 ? "fail" : "warn", missing ? `${missing} of ${all.length} pages lack a title, description or H1.` : `All ${all.length} pages have a title, description and H1.`, "Fill in the missing tags listed in the page table."));
  }
  if (seo.pages.length + seo.brokenLinks.length > 0) {
    checks.push(c("broken", "Broken internal pages", "high", seo.brokenLinks.length ? "fail" : "pass", seo.brokenLinks.length ? `${seo.brokenLinks.length} linked or listed pages return an error.` : `None among the ${seo.pages.length} pages crawled.`, "Fix or redirect the listed URLs."));
  }
  return checks;
}
