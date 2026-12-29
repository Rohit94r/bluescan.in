import * as cheerio from "cheerio";
import type { Check, TechStackItem } from "@/lib/types";
import type { FetchedPage } from "./net";
import { isWithin, registrableDomain } from "./target";

const absolute = (href: string | undefined, base: string): URL | null => {
  if (!href) return null;
  try {
    return new URL(href.trim(), base);
  } catch {
    return null;
  }
};

/** A bot wall or error page says nothing about the real site, so it must not be audited as if it were. */
export function blockedReason(page: FetchedPage): string | null {
  if (page.headers["cf-mitigated"]) return "a bot challenge was served instead of the page";
  if (page.status < 200 || page.status >= 300) return `the site answered HTTP ${page.status}`;
  return null;
}

export function headerChecks(page: FetchedPage): Check[] {
  const h = page.headers;
  const csp = h["content-security-policy"] ?? "";
  const base = { category: "security" as const };
  const checks: Check[] = [];

  const maxAge = Number(h["strict-transport-security"]?.match(/max-age\s*=\s*"?(\d+)/i)?.[1] ?? -1);
  checks.push({
    ...base, id: "hsts", title: "Strict-Transport-Security", severity: "medium",
    status: maxAge >= 15_552_000 ? "pass" : maxAge > 0 ? "warn" : "fail",
    detail: maxAge >= 0 ? h["strict-transport-security"] : "Missing, so a first visit can be downgraded to HTTP.",
    fix: maxAge >= 15_552_000 ? undefined : "Send: max-age=31536000; includeSubDomains",
  });

  const scriptSrc = (csp.match(/script-src(?:-elem)?\s([^;]*)/i) ?? csp.match(/default-src\s([^;]*)/i))?.[1] ?? null;
  const weakCsp = scriptSrc === null || (/'unsafe-inline'/.test(scriptSrc) && !/'(nonce-|sha\d{3}-|strict-dynamic)/.test(scriptSrc));
  checks.push({
    ...base, id: "csp", title: "Content-Security-Policy", severity: "medium",
    status: !csp ? "fail" : weakCsp ? "warn" : "pass",
    detail: !csp
      ? h["content-security-policy-report-only"] ? "Only a report-only policy is set, which blocks nothing." : "Missing, so injected scripts would run unrestricted."
      : weakCsp ? "Set, but it does not restrict inline scripts." : csp.slice(0, 200),
    fix: !csp || weakCsp ? "Restrict script-src with nonces or hashes instead of 'unsafe-inline'." : undefined,
  });

  const framing = /^(deny|sameorigin)$/i.test(h["x-frame-options"]?.trim() ?? "") || /frame-ancestors/i.test(csp);
  checks.push({
    ...base, id: "framing", title: "Clickjacking protection", severity: "medium", status: framing ? "pass" : "fail",
    detail: framing ? "Other sites cannot frame this page." : "Any site can load this page in a frame.",
    fix: framing ? undefined : "Send CSP frame-ancestors 'self', or X-Frame-Options: SAMEORIGIN.",
  });

  const nosniff = h["x-content-type-options"]?.toLowerCase().includes("nosniff") ?? false;
  checks.push({
    ...base, id: "nosniff", title: "X-Content-Type-Options", severity: "low", status: nosniff ? "pass" : "fail",
    detail: nosniff ? "nosniff is set." : "Missing, so browsers may guess content types.", fix: nosniff ? undefined : "Send: nosniff",
  });

  const referrer = h["referrer-policy"];
  const leaky = /unsafe-url|no-referrer-when-downgrade/i.test(referrer ?? "");
  checks.push({
    ...base, category: "privacy", id: "referrer", title: "Referrer-Policy", severity: "low",
    status: referrer && !leaky ? "pass" : "warn",
    detail: referrer ?? "Not set; the browser default applies.",
    fix: referrer && !leaky ? undefined : "Send: strict-origin-when-cross-origin",
  });

  const permissions = h["permissions-policy"];
  checks.push({
    ...base, category: "privacy", id: "permissions", title: "Permissions-Policy", severity: "low", status: permissions ? "pass" : "warn",
    detail: permissions?.slice(0, 200) ?? "Camera, microphone and location access are not restricted.",
    fix: permissions ? undefined : "Send: camera=(), microphone=(), geolocation=()",
  });

  const banner = [h["server"], h["x-powered-by"], h["x-aspnet-version"]].filter((v) => v && /\d+\.\d+/.test(v)).join(", ");
  checks.push({
    ...base, id: "banner", title: "Software version hidden", severity: "low", status: banner ? "warn" : "pass",
    detail: banner ? `Headers reveal: ${banner}.` : "Response headers do not reveal version numbers.",
    fix: banner ? "Remove version numbers from the Server and X-Powered-By headers." : undefined,
  });

  if (h["access-control-allow-origin"] === "*" && h["access-control-allow-credentials"] === "true") {
    checks.push({ ...base, id: "cors", title: "CORS policy", severity: "low", status: "warn", detail: "Allows every origin and also asks for credentials. Browsers reject this combination, which suggests a misconfiguration.", fix: "Allow only the origins that need access." });
  }

  const cookies = page.setCookies.map((c) => ({ name: c.split("=")[0].trim(), secure: /;\s*secure/i.test(c), httpOnly: /;\s*httponly/i.test(c) }));
  if (cookies.length > 0) {
    const insecure = cookies.filter((c) => !c.secure).map((c) => c.name);
    const exposed = cookies.filter((c) => !c.httpOnly && /sess|auth|token|sid$/i.test(c.name) && !/csrf|xsrf/i.test(c.name)).map((c) => c.name);
    checks.push({
      ...base, id: "cookies", title: "Cookie flags", severity: "medium",
      status: exposed.length ? "fail" : insecure.length ? "warn" : "pass",
      detail: exposed.length ? `Session-like cookies readable by scripts: ${exposed.join(", ")}.` : insecure.length ? `Cookies without Secure: ${insecure.join(", ")}.` : `All ${cookies.length} cookies are set safely.`,
      fix: exposed.length || insecure.length ? "Set Secure, HttpOnly and SameSite on session cookies." : undefined,
    });
  }
  return checks;
}

/** `http` is "refused" only when port 80 actively rejected the connection; null means it could not be tested. */
export function redirectCheck(http: FetchedPage | "refused" | null): Check {
  const base = { id: "https-redirect", category: "security" as const, title: "HTTP redirects to HTTPS", severity: "high" as const };
  if (!http) return { ...base, status: "unknown", detail: "Port 80 did not answer in time." };
  if (http === "refused") return { ...base, status: "pass", detail: "Plain HTTP is not served." };
  if (http.url.startsWith("https://")) return { ...base, status: "pass", detail: `http:// ends at ${http.url}.` };
  if (blockedReason(http)) return { ...base, status: "unknown", detail: `Not determined: on http://, ${blockedReason(http)}.` };
  return { ...base, status: "fail", detail: "The site can be used over unencrypted HTTP.", fix: "Redirect all http:// requests to https:// with a 301." };
}

const TRACKERS: [RegExp, string][] = [
  [/googletagmanager\.com|google-analytics\.com|gtag\/js/, "Google Analytics / Tag Manager"],
  [/doubleclick\.net|googlesyndication\.com|googleadservices\.com/, "Google Ads"],
  [/connect\.facebook\.net/, "Meta Pixel"],
  [/hotjar\.com/, "Hotjar"],
  [/clarity\.ms/, "Microsoft Clarity"],
  [/bat\.bing\.com/, "Microsoft Ads"],
  [/snap\.licdn\.com/, "LinkedIn Insight"],
  [/analytics\.tiktok\.com/, "TikTok Pixel"],
  [/js\.hs-scripts\.com|hs-analytics/, "HubSpot"],
  [/cdn\.segment\.com/, "Segment"],
  [/fullstory\.com/, "FullStory"],
  [/mixpanel\.com/, "Mixpanel"],
  [/static\.ads-twitter\.com/, "X Ads"],
];
const CONSENT = /onetrust|cookielaw|cookiebot|cookieyes|usercentrics|didomi|trustarc|iubenda|termly|osano|complianz|quantcast.{0,20}choice/i;

export function pageSafetyChecks(page: FetchedPage): { checks: Check[]; trackers: string[] } {
  const $ = cheerio.load(page.body);
  const domain = registrableDomain(new URL(page.url).hostname);
  const checks: Check[] = [];

  const loaded = $("script[src], img[src], iframe[src], link[rel=stylesheet][href]").toArray()
    .map((el) => absolute($(el).attr("src") ?? $(el).attr("href"), page.url)).filter((u): u is URL => u !== null);
  if (page.url.startsWith("https://")) {
    const mixed = loaded.filter((u) => u.protocol === "http:");
    checks.push({
      id: "mixed", category: "security", title: "No mixed content", severity: "medium", status: mixed.length ? "fail" : "pass",
      detail: mixed.length ? `${mixed.length} resources load over HTTP, for example ${mixed[0].href.slice(0, 120)}.` : "Every resource in the page source loads over HTTPS.",
      fix: mixed.length ? "Load every resource over https://." : undefined,
    });
  }

  const external = $("script[src]").toArray().filter((el) => {
    const u = absolute($(el).attr("src"), page.url);
    return u && /^https?:$/.test(u.protocol) && !isWithin(u.hostname, domain);
  });
  const unpinned = external.filter((el) => !$(el).attr("integrity"));
  // Informational: many vendors change their scripts in place, so integrity hashes are often impossible.
  if (unpinned.length) {
    checks.push({ id: "sri", category: "security", title: "Third-party scripts", severity: "low", status: "info", detail: `${unpinned.length} of ${external.length} third-party scripts have no integrity hash.`, fix: "Self-host fixed-version libraries or add an integrity attribute." });
  }

  const source = $("script").toArray().map((el) => `${$(el).attr("src") ?? ""} ${$(el).text()}`).join("\n");
  const trackers = TRACKERS.filter(([re]) => re.test(source)).map(([, name]) => name);
  const consent = CONSENT.test(page.body);
  checks.push({
    id: "trackers", category: "privacy", title: "Trackers and consent", severity: "medium",
    status: trackers.length === 0 ? "pass" : consent ? "pass" : "warn",
    detail: trackers.length === 0 ? "No known trackers in the page source." : `${trackers.join(", ")}. ${consent ? "A consent tool is present." : "No known consent tool was detected."}`,
    fix: trackers.length && !consent ? "Where the law requires it, ask for consent before loading trackers." : undefined,
  });

  const anchors = $("a[href]").toArray();
  const policy =
    anchors.find((el) => /privacy\s+(policy|notice|statement)|datenschutz|privacidad|confidentialit/i.test($(el).text())) ??
    anchors.find((el) => /^\s*privacy\b.{0,20}$/i.test($(el).text()) || /\/(privacy[-_]?(policy|notice|statement)|legal\/privacy)\b/i.test($(el).attr("href") ?? ""));
  checks.push({
    id: "privacy-policy", category: "privacy", title: "Privacy policy link", severity: "medium", status: policy ? "pass" : "warn",
    detail: policy ? absolute($(policy).attr("href"), page.url)?.href ?? "Found." : "No privacy policy link in the homepage source.",
    fix: policy ? undefined : "Link the privacy policy from every page footer.",
  });
  return { checks, trackers };
}

export function detectTech(page: FetchedPage): TechStackItem[] {
  const $ = cheerio.load(page.body);
  const h = page.headers;
  const html = page.body;
  const out = new Map<string, TechStackItem>();
  const add = (name: string, category: string, evidence: string, version?: string) => {
    const seen = out.get(name);
    if (!seen || (!seen.version && version)) out.set(name, { name, category, evidence, version });
  };

  const server = h["server"] ?? "";
  const cdn: [boolean, string, string][] = [
    [/cloudflare/i.test(server) || "cf-ray" in h, "Cloudflare", "cf-ray / server header"],
    ["x-vercel-id" in h, "Vercel", "x-vercel-id header"],
    ["x-nf-request-id" in h, "Netlify", "x-nf-request-id header"],
    ["x-amz-cf-id" in h, "Amazon CloudFront", "x-amz-cf-id header"],
    [/cache-.*-/.test(h["x-served-by"] ?? ""), "Fastly", "x-served-by header"],
    [/akamai/i.test(server) || "x-akamai-transformed" in h, "Akamai", "response headers"],
  ];
  for (const [hit, name, evidence] of cdn) if (hit) add(name, "CDN / Hosting", evidence);
  for (const [re, name] of [[/nginx(?:\/([\d.]+))?/i, "Nginx"], [/apache(?:\/([\d.]+))?/i, "Apache"], [/litespeed/i, "LiteSpeed"], [/microsoft-iis(?:\/([\d.]+))?/i, "Microsoft IIS"], [/caddy/i, "Caddy"]] as const) {
    const m = server.match(re);
    if (m) add(name, "Web server", "server header", m[1]);
  }
  const php = (h["x-powered-by"] ?? "").match(/php(?:\/([\d.]+))?/i);
  if (php) add("PHP", "Language", "x-powered-by header", php[1]);
  if (/express/i.test(h["x-powered-by"] ?? "")) add("Express", "Framework", "x-powered-by header");

  const generator = $('meta[name="generator" i]').attr("content") ?? "";
  const gen = generator.match(/^(WordPress|Drupal|Joomla!?|Hugo|Ghost|Jekyll|Gatsby|Astro|Docusaurus|Wix\.com|Webflow|Squarespace|Shopify|TYPO3|Hexo|Eleventy)[^\d]*v?([\d.]+)?/i);
  if (gen) add(gen[1], "CMS / Generator", "generator tag", gen[2]);

  const markers: [RegExp, string, string][] = [
    [/\/wp-(content|includes)\//, "WordPress", "CMS / Generator"],
    [/cdn\.shopify\.com/, "Shopify", "Commerce"],
    [/static\.wixstatic\.com/, "Wix", "CMS / Generator"],
    [/\/_next\/static\//, "Next.js", "Framework"],
    [/\/_nuxt\//, "Nuxt", "Framework"],
    [/data-reactroot|\/_next\/static\/|react-dom/, "React", "Framework"],
    [/ng-version="/, "Angular", "Framework"],
    [/data-v-[0-9a-f]{8}/, "Vue.js", "Framework"],
    [/fonts\.(googleapis|gstatic)\.com/, "Google Fonts", "Fonts"],
  ];
  for (const [re, name, category] of markers) if (re.test(html)) add(name, category, "page source");

  const libs: [RegExp, string][] = [
    [/jquery-ui[.@/-]v?(\d+\.\d+\.\d+)/i, "jQuery UI"],
    [/jquery-migrate(?:\.min)?(?:\.js\?ver=|[.@/-])v?(\d+\.\d+\.\d+)/i, "jQuery Migrate"],
    [/(?:^|\/)jquery(?:(?:\.min)?\.js\?ver=|[@/-])v?(\d+\.\d+\.\d+)/i, "jQuery"],
    [/bootstrap(?:(?:\.bundle)?(?:\.min)?\.js\?ver=|[@/-])v?(\d+\.\d+\.\d+)/i, "Bootstrap"],
    [/angular(?:\.?js)?[@/-]v?(1\.\d+\.\d+)/i, "AngularJS"],
    [/\/vue[@/-]v?(\d+\.\d+\.\d+)/i, "Vue.js"],
    [/lodash(?:\.js)?[@/-]v?(\d+\.\d+\.\d+)/i, "Lodash"],
    [/moment(?:\.js)?[@/-]v?(\d+\.\d+\.\d+)/i, "Moment.js"],
    [/handlebars(?:\.js)?[@/-]v?(\d+\.\d+\.\d+)/i, "Handlebars"],
    [/axios[@/-]v?(\d+\.\d+\.\d+)/i, "Axios"],
    [/dompurify[@/-]v?(\d+\.\d+\.\d+)/i, "DOMPurify"],
    [/swiper[@/-]v?(\d+\.\d+\.\d+)/i, "Swiper"],
  ];
  $("script[src]").each((_, el) => {
    const src = $(el).attr("src") ?? "";
    for (const [re, name] of libs) {
      const m = src.match(re);
      if (m) add(name, "JavaScript library", src.slice(0, 120), m[1]);
    }
  });
  return [...out.values()];
}
