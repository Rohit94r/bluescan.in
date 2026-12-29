import type { Metadata } from "next";
import { PageTitle, Prose, SitePage } from "@/components/SitePage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Dark Scan stores, what stays in your browser, and which services receive the domain or IP address you scan.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <SitePage>
      <PageTitle title="Privacy" intro="There are no accounts, and this site sets no tracking cookies. Your reports stay in your browser, but the target you scan is sent to the services that supply the results." />
      <Prose heading="What stays in your browser">
        <p>Reports, vendors and your theme are kept in this browser&apos;s local storage. They are not encrypted, so anyone who can use this browser profile can read them. Clear local cache removes all reports and vendors.</p>
      </Prose>
      <Prose heading="What our server handles">
        <p>The server receives the target you enter and streams the report back without saving it. Your IP address is held in memory to limit how many scans can be started per minute. The hosting provider may keep standard request logs.</p>
      </Prose>
      <Prose heading="Who receives the target">
        <p>To build a report, the server contacts the website you scan and sends its domain or IP address to some of these services. They do not receive your IP address from us.</p>
        <ul>
          <li>DNS and threat filtering: Cloudflare, Quad9, CleanBrowsing and DroneBL</li>
          <li>Network and registration data: Team Cymru, RIPE NCC, and domain registries through rdap.org</li>
          <li>Security data: Shodan, AlienVault OTX, and VirusTotal when configured</li>
          <li>Certificate logs: Cert Spotter and crt.sh</li>
          <li>Performance: Google PageSpeed Insights when configured</li>
        </ul>
        <p>OSV receives the names and versions of JavaScript libraries found on the site, but not the site itself.</p>
        <p>Do not scan a hostname that is itself confidential.</p>
      </Prose>
    </SitePage>
  );
}
