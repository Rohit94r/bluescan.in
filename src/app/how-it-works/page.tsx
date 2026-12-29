import type { Metadata } from "next";
import { PageTitle, Prose, SitePage } from "@/components/SitePage";

export const metadata: Metadata = {
  title: "How the Scanner Works",
  description: "What Dark Scan checks, where each result comes from, how the score is calculated, and what a scan cannot tell you.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorksPage() {
  return (
    <SitePage>
      <PageTitle title="How it works" intro="Dark Scan reads what a website already shows to every visitor, then compares it with public security data. Anything it cannot measure is reported as not checked." />
      <Prose heading="What is checked">
        <ul>
          <li><strong>Security:</strong> certificate and TLS versions, HTTPS redirect, security headers, cookies, mixed content, CAA and DNSSEC.</li>
          <li><strong>Known vulnerabilities:</strong> JavaScript library versions against OSV, and server software seen by Shodan against public CVE data.</li>
          <li><strong>Reputation:</strong> the threat lists used by Quad9, Cloudflare and CleanBrowsing, plus VirusTotal when it is configured.</li>
          <li><strong>Email:</strong> SPF and DMARC. DKIM is not checked, because its record name is only visible inside a sent message.</li>
          <li><strong>Privacy:</strong> known trackers, consent tools, a privacy policy link and related headers.</li>
          <li><strong>SEO:</strong> indexing rules, titles, descriptions, headings, canonical, structured data, robots.txt, sitemap and image text.</li>
          <li><strong>Blog:</strong> feed, publishing activity, and the basics of recent posts.</li>
        </ul>
      </Prose>
      <Prose heading="Quick Scan and Full Vendor Audit">
        <p>A Quick Scan audits the homepage and up to two recent posts. A Full Vendor Audit also crawls up to 40 inner pages and five posts, searches certificate logs for subdomains, tests for obsolete TLS versions, and runs Lighthouse when it is configured. The crawler follows robots.txt.</p>
      </Prose>
      <Prose heading="How the score is calculated">
        <p>Each check is worth 30, 10, 5 or 2 points for critical, high, medium or low impact. A pass earns all of them and a partial result earns half. Areas are then weighted: security 50%, email 15%, SEO 15%, privacy 10% and content 10%.</p>
        <p>Checks that could not run are left out, and areas with no results are not counted. A critical security failure caps the score at 45, and a malware or phishing flag caps it at 20.</p>
      </Prose>
      <Prose heading="What a scan cannot tell you">
        <ul>
          <li>It does not log in, submit forms, guess passwords or attempt an exploit, so it is not a penetration test.</li>
          <li>Port data comes from Shodan and may be days old. Dark Scan does not probe ports itself.</li>
          <li>Server vulnerabilities are matched by version number. Many systems are patched without changing that number.</li>
          <li>Pages are read as HTML, without running JavaScript, so content added by scripts is not seen.</li>
          <li>A good grade means the checks passed. It does not prove a site is safe.</li>
        </ul>
      </Prose>
    </SitePage>
  );
}
