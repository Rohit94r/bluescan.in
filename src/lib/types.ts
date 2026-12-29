export type ScanMode = "Quick Scan" | "Full Vendor Audit";

/** Everything the scanner reports is either measured or explicitly marked as unavailable. */
export type CheckStatus = "pass" | "warn" | "fail" | "info" | "unknown";
export type Severity = "critical" | "high" | "medium" | "low";
export type Category = "security" | "email" | "privacy" | "seo" | "content";

export interface Check {
  id: string;
  category: Category;
  title: string;
  status: CheckStatus;
  severity: Severity;
  detail: string;
  fix?: string;
}

export interface CategoryScore {
  category: Category;
  /** null when nothing in the category could be measured. */
  score: number | null;
  passed: number;
  warned: number;
  failed: number;
}

export interface DnsRecord {
  type: "A" | "AAAA" | "CNAME" | "MX" | "NS" | "TXT" | "CAA";
  value: string;
  ttl?: number;
}

export interface SslCertInfo {
  /** Chain trusted, hostname matches, and inside its validity window. */
  valid: boolean;
  error: string | null;
  issuer: string;
  subject: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number;
  protocol: string;
  cipher: string;
  sans: string[];
  /** Obsolete protocol versions the server accepted; null when not tested. */
  legacyProtocols: string[] | null;
}

export interface TechStackItem {
  name: string;
  category: string;
  version?: string;
  evidence: string;
}

export interface CveItem {
  id: string;
  severity: "UNKNOWN" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  cvss: number | null;
  summary: string;
  component: string;
  published: string | null;
  knownExploited: boolean;
  source: "Shodan InternetDB" | "OSV";
  url: string;
}

export interface ReputationSource {
  source: string;
  verdict: "clean" | "suspicious" | "malicious" | "unavailable";
  detail: string;
}

export interface ThreatPulse {
  id: string;
  title: string;
  author: string;
  created: string;
  tags: string[];
}

export interface Exposure {
  ports: number[];
  hostnames: string[];
  cpes: string[];
  tags: string[];
}

export interface NetworkInfo {
  asn: string | null;
  asnName: string | null;
  prefix: string | null;
  country: string | null;
}

export interface DomainRegistration {
  domain: string;
  registrar: string | null;
  created: string | null;
  expires: string | null;
  status: string[];
}

export interface PageReport {
  url: string;
  status: number | null;
  title: string | null;
  titleLength: number;
  description: string | null;
  descriptionLength: number;
  h1Count: number;
  wordCount: number;
  imagesMissingAlt: number;
  images: number;
  canonical: string | null;
  noindex: boolean;
  schemaTypes: string[];
  issues: string[];
}

export interface BlogPost {
  title: string;
  url: string;
  published: string | null;
}

export interface BlogReport {
  /** Where the blog was found; null when none was detected. */
  url: string | null;
  feedUrl: string | null;
  posts: BlogPost[];
  lastPublished: string | null;
  /** Average days between the posts in the feed. */
  cadenceDays: number | null;
  audited: PageReport[];
}

export interface SeoReport {
  home: PageReport;
  robotsTxt: boolean;
  sitemapUrl: string | null;
  sitemapUrlCount: number;
  pages: PageReport[];
  brokenLinks: { url: string; status: number }[];
}

export interface Lighthouse {
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  lcp: string | null;
  cls: string | null;
  tbt: string | null;
}

export type TrustGrade = "A+" | "A" | "B" | "C" | "D" | "F" | "N/A";

export interface ScanResult {
  id: string;
  target: string;
  isIp: boolean;
  mode: ScanMode;
  timestamp: string;
  durationMs: number;
  pinned: boolean;
  /** Score of the previous scan of this target in this browser. */
  previousScore?: number | null;
  /** 0-100, higher is better. null when the target exposed nothing to measure. */
  score: number | null;
  trustGrade: TrustGrade;
  riskLabel: "Low Risk" | "Moderate Risk" | "Elevated Risk" | "High Risk" | "Not enough data";
  categories: CategoryScore[];
  checks: Check[];
  ipAddress: string;
  network: NetworkInfo;
  registration: DomainRegistration | null;
  finalUrl: string | null;
  httpStatus: number | null;
  responseTimeMs: number | null;
  pageTitle: string | null;
  dnsRecords: DnsRecord[];
  ssl: SslCertInfo | null;
  technologies: TechStackItem[];
  trackers: string[];
  subdomains: string[];
  /** Names seen in certificates that no longer resolve. */
  inactiveSubdomains: number;
  exposure: Exposure | null;
  reputation: ReputationSource[];
  threatPulses: ThreatPulse[] | null;
  cves: CveItem[];
  seo: SeoReport | null;
  blog: BlogReport | null;
  lighthouse: Lighthouse | null;
  /** Raw observations behind the report. Missing on reports saved before this existed. */
  evidence?: { responseHeaders: Record<string, string>; log: StageEvent[] };
  /** Sources that were skipped or failed, so gaps are never mistaken for a pass. */
  notices: string[];
}

export type StageId =
  | "dns"
  | "tls"
  | "http"
  | "network"
  | "reputation"
  | "exposure"
  | "subdomains"
  | "seo"
  | "blog"
  | "lighthouse";

export type StageStatus = "queued" | "running" | "done" | "failed" | "skipped";

export interface StageEvent {
  type: "stage";
  id: StageId;
  status: StageStatus;
  detail: string;
  atMs: number;
}

/** One JSON object per line from POST /api/scan. */
export type ScanEvent =
  | StageEvent
  | { type: "result"; result: ScanResult }
  | { type: "error"; message: string };

export interface VendorRecord {
  id: string;
  name: string;
  domain: string;
  category: string;
  addedAt: string;
}
