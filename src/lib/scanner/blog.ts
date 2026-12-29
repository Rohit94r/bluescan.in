import * as cheerio from "cheerio";
import type { BlogPost, BlogReport, Check } from "@/lib/types";
import { fetchPage, mapLimit } from "./net";
import { analyzePage, type PageAnalysis, type Robots, type SitemapEntry } from "./seo";
import { isWithin, registrableDomain } from "./target";

const SECTION = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(blogs?|news|articles?|insights|posts|journal|stories|magazine|newsroom)(?:\/|$)/i;

export function parseFeed(xml: string, base: string): BlogPost[] | null {
  const $ = cheerio.load(xml, { xml: true });
  const items = $("rss > channel > item, feed > entry, rdf\\:RDF > item").toArray();
  if (items.length === 0 && $("rss, feed, rdf\\:RDF").length === 0) return null;
  return items.map((el) => {
    const item = $(el);
    const alternate = item.children("link").toArray().find((l) => !$(l).attr("rel") || $(l).attr("rel") === "alternate");
    const href = (alternate && ($(alternate).attr("href") || $(alternate).text().trim())) || item.children("guid").text().trim();
    const date = Date.parse(item.children("pubDate, published, dc\\:date").first().text() || item.children("updated").first().text());
    return {
      title: cheerio.load(item.children("title").text()).text().trim() || "Untitled",
      url: URL.parse(href, base)?.href ?? "",
      published: Number.isNaN(date) ? null : new Date(date).toISOString(),
    };
  }).filter((p) => /^https?:/.test(p.url));
}

export function cadence(posts: BlogPost[]): { last: string | null; days: number | null } {
  const times = posts.flatMap((p) => (p.published ? [Date.parse(p.published)] : [])).sort((a, b) => b - a);
  return {
    last: times.length ? new Date(times[0]).toISOString() : null,
    days: times.length > 1 ? Math.round((times[0] - times[times.length - 1]) / 86_400_000 / (times.length - 1)) : null,
  };
}

function findSection(home: PageAnalysis, sitemap: SitemapEntry[], domain: string): string | null {
  for (const link of home.links) {
    const url = new URL(link);
    if (!isWithin(url.hostname, domain)) continue;
    if (/^(blog|news)\./.test(url.hostname)) return `${url.origin}/`;
    if (SECTION.test(url.pathname)) return url.origin + url.pathname.match(SECTION)![0];
  }
  const listed = sitemap.map((e) => new URL(e.url)).find((u) => isWithin(u.hostname, domain) && SECTION.test(u.pathname));
  return listed ? listed.origin + listed.pathname.match(SECTION)![0] : null;
}

export async function inspectBlog(
  home: PageAnalysis, homeHtml: string, sitemap: SitemapEntry[], robots: Robots | null, auditLimit: number, signal: AbortSignal
): Promise<{ report: BlogReport; checks: Check[] }> {
  const homeUrl = home.report.url;
  const domain = registrableDomain(new URL(homeUrl).hostname);
  const allowed = (url: string) => {
    const u = new URL(url);
    return isWithin(u.hostname, domain) && (u.origin !== new URL(homeUrl).origin || (robots?.allows(u.pathname) ?? true));
  };
  const declared = (html: string, base: string) => {
    const $ = cheerio.load(html);
    return $('link[type="application/rss+xml"], link[type="application/atom+xml"]').toArray()
      .filter((el) => !/comments/i.test($(el).attr("title") ?? "") && !/\/comments\//.test($(el).attr("href") ?? ""))
      .flatMap((el) => URL.parse($(el).attr("href") ?? "", base)?.href ?? []);
  };
  const get = (url: string) => fetchPage(url, { signal, timeoutMs: 7000 }).then((p) => (p.status === 200 ? p : null), () => null);

  const section = findSection(home, sitemap, domain);
  const index = section && allowed(section) ? await get(section) : null;
  const origin = new URL(homeUrl).origin;
  const guesses = section ? [`${section.replace(/\/$/, "")}/feed`, `${section.replace(/\/$/, "")}/rss.xml`, `${origin}/feed`, `${origin}/rss.xml`] : [];
  const feeds = [...new Set([...(index ? declared(index.body, index.url) : []), ...declared(homeHtml, homeUrl), ...guesses])].slice(0, 6);

  let feedUrl: string | null = null;
  let posts: BlogPost[] = [];
  for (const url of feeds) {
    const page = await get(url);
    const parsed = page && parseFeed(page.body, page.url);
    if (parsed?.length) {
      feedUrl = url;
      posts = parsed;
      break;
    }
  }
  if (posts.length === 0 && section) {
    const prefix = section.replace(/\/$/, "") + "/";
    const listed = sitemap.filter((e) => e.url.startsWith(prefix) && e.url !== prefix)
      .sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""))
      .map((e) => e.url);
    const linked = index ? analyzePage(index).links.filter((u) => u.startsWith(prefix) && u !== prefix && !/\/(tag|category|author|page)\//.test(u)) : [];
    // lastmod is an edit date, not a publish date, so no publish date is claimed here.
    posts = [...new Set([...listed, ...linked])].slice(0, 30).map((url) => ({
      title: decodeSlug(url), url, published: null,
    }));
  }

  const exists = posts.length > 0 || index !== null;
  if (!exists) {
    return {
      report: { url: null, feedUrl: null, posts: [], lastPublished: null, cadenceDays: null, audited: [] },
      checks: [{ id: "blog", category: "content", title: "Blog", severity: "low", status: "info", detail: "No blog, news section or feed was found." }],
    };
  }

  const audited = (await mapLimit(posts.filter((p) => allowed(p.url)).slice(0, auditLimit), 3, async (post) => {
    const page = await get(post.url);
    return page ? analyzePage(page) : null;
  })).filter((a): a is PageAnalysis => a !== null);

  const { last, days } = cadence(posts);
  const report: BlogReport = {
    url: index?.url ?? section, feedUrl, posts: posts.slice(0, 20), lastPublished: last, cadenceDays: days,
    audited: audited.map((a) => a.report),
  };
  const c = (id: string, title: string, severity: Check["severity"], status: Check["status"], detail: string, fix?: string): Check =>
    ({ id, category: "content", title, severity, status, detail, fix: status === "pass" ? undefined : fix });
  const checks: Check[] = [
    c("feed", "RSS or Atom feed", "low", feedUrl ? "pass" : "warn", feedUrl ?? "No feed found.", "Publish a feed and link it in the page head."),
  ];
  if (last) {
    const age = Math.floor((Date.now() - Date.parse(last)) / 86_400_000);
    checks.push(c("freshness", "Publishing activity", "medium", age <= 90 ? "pass" : age <= 365 ? "warn" : "fail", `Last post ${Math.max(0, age)} days ago${days !== null ? `, about one every ${Math.max(1, days)} days` : ""}.`, "Publish or update posts regularly."));
  } else {
    checks.push(c("freshness", "Publishing activity", "medium", "unknown", "Post dates were not available without a feed."));
  }
  const n = audited.length;
  if (n > 0) {
    const share = (ok: PageAnalysis[], id: string, title: string, severity: Check["severity"], what: string, fix: string) =>
      c(id, title, severity, ok.length === n ? "pass" : ok.length === 0 ? "fail" : "warn", `${ok.length} of ${n} recent posts ${what}.`, fix);
    checks.push(
      share(audited.filter((a) => a.report.title && a.report.description && a.report.h1Count > 0), "post-basics", "Post titles, descriptions and headings", "high", "have a title, description and H1", "Fill in the missing tags on each post."),
      share(audited.filter((a) => a.report.wordCount >= 300), "post-depth", "Post depth", "medium", "have at least 300 words on the page", "Expand thin posts or merge them."),
      share(audited.filter((a) => a.report.schemaTypes.some((t) => /Article|BlogPosting/.test(t))), "post-schema", "Article structured data", "medium", "have Article structured data", "Add BlogPosting JSON-LD with headline, author and datePublished."),
      share(audited.filter((a) => a.hasAuthor && a.hasDate), "post-byline", "Author and date", "medium", "state an author and publish date", "Show who wrote each post and when.")
    );
  }
  return { report, checks };
}

function decodeSlug(url: string): string {
  const slug = new URL(url).pathname.split("/").filter(Boolean).pop() ?? url;
  try {
    return decodeURIComponent(slug).replace(/\.\w+$/, "").replace(/[-_]+/g, " ");
  } catch {
    return slug;
  }
}
