import { describe, expect, it } from "vitest";
import { cadence, parseFeed } from "@/lib/scanner/blog";
import { evaluateDmarc, evaluateSpf } from "@/lib/scanner/dns";
import { fetchPage } from "@/lib/scanner/net";
import { overall } from "@/lib/scanner/score";
import { analyzePage, parseRobots, parseSitemap } from "@/lib/scanner/seo";
import { isPublicIp, parseTarget, registrableDomain } from "@/lib/scanner/target";
import { blockedReason, detectTech, headerChecks } from "@/lib/scanner/web";
import { rateLimit } from "@/lib/rate-limit";
import type { Check } from "@/lib/types";

const page = (over: object) => ({ url: "https://site.org/", status: 200, headers: {}, setCookies: [], body: "", chain: [], timeMs: 1, ...over });

describe("target validation", () => {
  it.each([
    ["https://Example.com/path?q=1", "example.com"],
    ["example.com:8443", "example.com"],
    ["münchen.de", "xn--mnchen-3ya.de"],
    ["8.8.8.8", "8.8.8.8"],
    ["2606:4700:4700::1111", "2606:4700:4700::1111"],
  ])("accepts %s", (raw, want) => expect(parseTarget(raw).target).toBe(want));

  it.each([
    "", "localhost", "http://127.0.0.1", "0x7f.1", "2130706433", "10.0.0.5", "169.254.169.254", "192.168.1.1",
    "::1", "[::1]", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "db.internal", "file:///etc/passwd", "a b.com", "-bad.com", "single",
  ])("rejects %s", (raw) => expect(() => parseTarget(raw)).toThrow());

  it("classifies addresses", () => {
    expect(isPublicIp("1.1.1.1")).toBe(true);
    expect(isPublicIp("100.64.0.1")).toBe(false);
    expect(isPublicIp("2002:7f00:1::")).toBe(false);
  });
  it("finds the registrable domain", () => {
    expect(registrableDomain("a.b.example.co.in")).toBe("example.co.in");
    expect(registrableDomain("www.example.com")).toBe("example.com");
  });
  it("refuses internal addresses and odd ports at connection time", async () => {
    await expect(fetchPage("http://127.0.0.1/")).rejects.toThrow(/Non-public/);
    await expect(fetchPage("http://[::1]/")).rejects.toThrow(/Non-public/);
    await expect(fetchPage("http://localhost/")).rejects.toThrow(/public address/);
    await expect(fetchPage("http://example.com:22/")).rejects.toThrow(/port/);
  });
});

describe("mail policy", () => {
  it("grades SPF", () => {
    expect(evaluateSpf([]).status).toBe("fail");
    expect(evaluateSpf(["v=spf1 +all"]).status).toBe("fail");
    expect(evaluateSpf(["v=spf1 ?all"]).status).toBe("warn");
    expect(evaluateSpf(["v=spf1 include:x.org -all"]).status).toBe("pass");
    expect(evaluateSpf(["v=spf1 -all", "v=spf1 ~all"]).status).toBe("fail");
    expect(evaluateSpf(["v=spf1 redirect=_spf.x.org"]).status).toBe("pass");
  });
  it("grades DMARC", () => {
    expect(evaluateDmarc([]).status).toBe("fail");
    expect(evaluateDmarc(["v=DMARC1; p=none; sp=reject"]).status).toBe("warn");
    expect(evaluateDmarc(["v=DMARC1; p=reject"]).status).toBe("pass");
  });
});

describe("page analysis", () => {
  it("reads SEO fields", () => {
    const a = analyzePage(page({
      body: `<html lang="en"><head><title> Hello  world </title><meta name="description" content="d"><meta name="robots" content="noindex">
      <script type="application/ld+json">{"@graph":[{"@type":"Article","author":{"@type":"Person"}}]}</script><script type="application/ld+json">{bad</script></head>
      <body><h1>One</h1><p>two</p><p>three</p><img src=a><img src=b alt=""><a href="/x#y">l</a><script>ignored words</script></body></html>`,
    }));
    expect(a.report).toMatchObject({ title: "Hello world", noindex: true, h1Count: 1, wordCount: 4, images: 2, imagesMissingAlt: 1, schemaTypes: ["Article", "Person"] });
    expect(a.links).toEqual(["https://site.org/x"]);
    expect(a.invalidSchema).toBe(1);
  });
  it("does not audit error pages or challenges", () => {
    expect(blockedReason(page({ status: 403 }))).toMatch(/403/);
    expect(blockedReason(page({ headers: { "cf-mitigated": "challenge" } }))).toMatch(/challenge/);
    expect(blockedReason(page({}))).toBeNull();
  });
  it("judges header values, not just presence", () => {
    const status = (headers: object, id: string) => headerChecks(page({ headers })).find((c) => c.id === id)?.status;
    expect(status({ "strict-transport-security": "max-age=0" }, "hsts")).toBe("fail");
    expect(status({ "content-security-policy": "script-src 'unsafe-inline'" }, "csp")).toBe("warn");
    expect(status({ "content-security-policy": "script-src 'nonce-a' 'unsafe-inline'; frame-ancestors 'none'" }, "csp")).toBe("pass");
    expect(status({ "content-security-policy": "frame-ancestors 'none'" }, "framing")).toBe("pass");
  });
  it("reads library versions", () => {
    const tech = detectTech(page({ body: `<script src="/js/jquery-3.4.1.min.js"></script><script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script><script src="https://cdn.jsdelivr.net/npm/bootstrap@4.3.1/dist/js/bootstrap.min.js"></script>` }));
    expect(tech.find((t) => t.name === "jQuery")?.version).toBe("3.4.1");
    expect(tech.find((t) => t.name === "Bootstrap")?.version).toBe("4.3.1");
  });
});

describe("robots, sitemap and feeds", () => {
  it("applies the longest matching robots rule", () => {
    const r = parseRobots("User-agent: a\nUser-agent: *\nDisallow: /p\nAllow: /p/ok$\nDisallow: /*.php\n\nUser-agent: b\nDisallow: /\nSitemap: https://x.org/s.xml");
    expect([r.allows("/"), r.allows("/p/1"), r.allows("/p/ok"), r.allows("/a.php")]).toEqual([true, false, true, false]);
    expect(r.sitemaps).toEqual(["https://x.org/s.xml"]);
  });
  it("reads sitemaps", () => {
    expect(parseSitemap(`<urlset><url><loc>https://x.org/a</loc><lastmod>2026-01-01</lastmod></url></urlset>`)?.entries).toEqual([{ url: "https://x.org/a", lastmod: "2026-01-01" }]);
    expect(parseSitemap("<html></html>")).toBeNull();
  });
  it("reads RSS and Atom", () => {
    const rss = parseFeed(`<rss><channel><item><title><![CDATA[A &amp; B]]></title><link>/a</link><pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate></item><item><title>C</title><link>/c</link><pubDate>Sun, 11 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>`, "https://x.org/")!;
    expect(rss[0]).toEqual({ title: "A & B", url: "https://x.org/a", published: "2026-01-01T00:00:00.000Z" });
    expect(cadence(rss)).toEqual({ last: "2026-01-11T00:00:00.000Z", days: 10 });
    const atom = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>T</title><link rel="self" href="/no"/><link rel="alternate" href="/yes"/><updated>2026-02-01T00:00:00Z</updated></entry></feed>`, "https://x.org/")!;
    expect(atom[0].url).toBe("https://x.org/yes");
    expect(parseFeed("<html></html>", "https://x.org/")).toBeNull();
  });
});

describe("scoring", () => {
  const check = (over: Partial<Check>): Check => ({ id: "x", category: "security", title: "", status: "pass", severity: "high", detail: "", ...over });
  it("ignores unknown results", () => {
    expect(overall([check({}), check({ status: "unknown", severity: "critical" })], true).score).toBe(100);
  });
  it("caps critical failures and flagged sites", () => {
    const good = Array.from({ length: 30 }, () => check({}));
    expect(overall([...good, check({ id: "tls", severity: "critical", status: "fail" })], true).score).toBe(45);
    expect(overall([...good, check({ id: "reputation", severity: "critical", status: "fail" })], true).trustGrade).toBe("F");
  });
  it("gives no grade when nothing was reachable", () => {
    expect(overall([check({})], false).trustGrade).toBe("N/A");
  });
  it("limits requests per window", () => {
    expect([rateLimit("k", 2, 0), rateLimit("k", 2, 1000), rateLimit("k", 2, 2000), rateLimit("k", 2, 60_001)]).toEqual([0, 0, 58, 0]);
  });
});
