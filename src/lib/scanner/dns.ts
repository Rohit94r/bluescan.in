import dns from "node:dns/promises";
import type { Check, DnsRecord, DomainRegistration, NetworkInfo } from "@/lib/types";
import { fetchJson } from "./net";
import { isPublicIp, registrableDomain, ScanInputError } from "./target";

export interface DnsReport {
  records: DnsRecord[];
  /** Public addresses only. */
  ips: string[];
}

const orEmpty = <T>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

export async function inspectDns(target: string): Promise<DnsReport> {
  const [a, aaaa, cname, mx, ns, txt, caa] = await Promise.all([
    orEmpty(dns.resolve4(target, { ttl: true })),
    orEmpty(dns.resolve6(target, { ttl: true })),
    orEmpty(dns.resolveCname(target)),
    orEmpty(dns.resolveMx(target)),
    orEmpty(dns.resolveNs(target)),
    orEmpty(dns.resolveTxt(target)),
    orEmpty(dns.resolveCaa(target)),
  ]);

  const all = [...a, ...aaaa];
  const ips = all.map((r) => r.address).filter(isPublicIp);
  if (all.length > 0 && ips.length === 0) {
    throw new ScanInputError(`${target} points to a private address, so it cannot be scanned.`);
  }
  if (all.length === 0 && mx.length === 0 && ns.length === 0 && txt.length === 0) {
    throw new ScanInputError(`${target} was not found in DNS. Check the spelling and try again.`);
  }

  const records: DnsRecord[] = [
    ...a.map((r) => ({ type: "A" as const, value: r.address, ttl: r.ttl })),
    ...aaaa.map((r) => ({ type: "AAAA" as const, value: r.address, ttl: r.ttl })),
    ...cname.map((value) => ({ type: "CNAME" as const, value })),
    ...mx.sort((x, y) => x.priority - y.priority).map((r) => ({ type: "MX" as const, value: `${r.priority} ${r.exchange || "."}` })),
    ...ns.map((value) => ({ type: "NS" as const, value })),
    ...caa.map((r) => ({ type: "CAA" as const, value: caaText(r) })),
    ...txt.map((parts) => ({ type: "TXT" as const, value: parts.join("").slice(0, 300) })),
  ];
  return { records, ips };
}

function caaText(record: object): string {
  const { critical, type: _type, ...rest } = record as Record<string, unknown>;
  void _type;
  return `${critical ?? 0} ${Object.entries(rest).map(([k, v]) => `${k} "${v}"`).join(" ")}`;
}

export function evaluateSpf(txt: string[]): Pick<Check, "status" | "detail" | "fix"> {
  const spf = txt.filter((t) => /^v=spf1(\s|$)/i.test(t));
  if (spf.length === 0) {
    return { status: "fail", detail: "No SPF record, so receivers cannot tell which servers may send mail for this domain.", fix: "Publish a TXT record such as: v=spf1 include:<your mail provider> -all" };
  }
  if (spf.length > 1) {
    return { status: "fail", detail: `${spf.length} SPF records found. Receivers treat more than one as an error.`, fix: "Merge them into a single v=spf1 record." };
  }
  if (/\+?\ball\b/i.test(spf[0]) && !/[-~?]all\b/i.test(spf[0])) {
    return { status: "fail", detail: "SPF ends in +all, which authorises every server on the internet.", fix: "End the record with -all or ~all." };
  }
  if (/\?all\b/i.test(spf[0])) {
    return { status: "warn", detail: "SPF ends in ?all (neutral), which gives no protection.", fix: "End the record with -all or ~all." };
  }
  return { status: "pass", detail: spf[0].slice(0, 200) };
}

export function evaluateDmarc(txt: string[]): Pick<Check, "status" | "detail" | "fix"> {
  const record = txt.find((t) => /^v=DMARC1\b/i.test(t));
  if (!record) {
    return { status: "fail", detail: "No DMARC record, so spoofed mail from this domain is not rejected.", fix: "Publish _dmarc TXT: v=DMARC1; p=quarantine; rua=mailto:<reports address>" };
  }
  const policy = record.match(/;\s*p\s*=\s*(\w+)/i)?.[1]?.toLowerCase();
  if (policy !== "quarantine" && policy !== "reject") {
    return { status: "warn", detail: `DMARC policy is p=${policy ?? "missing"}, which only monitors spoofed mail.`, fix: "Move to p=quarantine, then p=reject once reports look clean." };
  }
  return { status: "pass", detail: record.slice(0, 200) };
}

/** Email and DNS hygiene apply to the registrable domain, even when a subdomain is scanned. */
export async function inspectMailAndZone(target: string): Promise<Check[]> {
  const domain = registrableDomain(target);
  const lookup = (p: Promise<string[][]>) =>
    p.then((r) => r.map((parts) => parts.join("")), (err: NodeJS.ErrnoException) => {
      if (err.code === "ENODATA" || err.code === "ENOTFOUND") return [];
      return null; // The lookup itself failed, which is not the same as "no record".
    });
  const [txt, dmarc, caa, ds] = await Promise.all([
    lookup(dns.resolveTxt(domain)),
    lookup(dns.resolveTxt(`_dmarc.${domain}`)),
    dns.resolveCaa(domain).then((r) => r.length > 0, (err: NodeJS.ErrnoException) =>
      err.code === "ENODATA" || err.code === "ENOTFOUND" ? false : null
    ),
    fetchJson<{ Status: number; Answer?: { type: number }[] }>(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=DS`,
      { headers: { Accept: "application/dns-json" }, timeoutMs: 5000 }
    ).then((r) => (r.Status === 0 ? Boolean(r.Answer?.some((x) => x.type === 43)) : null), () => null),
  ]);

  const failed = { status: "unknown" as const, detail: "The DNS lookup failed, so this could not be checked." };
  return [
    { id: "spf", category: "email", title: "SPF record", severity: "medium", ...(txt ? evaluateSpf(txt) : failed) },
    { id: "dmarc", category: "email", title: "DMARC policy", severity: "high", ...(dmarc ? evaluateDmarc(dmarc) : failed) },
    {
      id: "caa", category: "security", title: "CAA record", severity: "low",
      ...(caa === null ? failed : caa
        ? { status: "pass" as const, detail: "Certificate issuance is restricted to named authorities." }
        : { status: "warn" as const, detail: "Any certificate authority may issue certificates for this domain.", fix: "Add a CAA record naming the authorities you use." }),
    },
    {
      id: "dnssec", category: "security", title: "DNSSEC", severity: "low",
      ...(ds === null ? failed : ds
        ? { status: "pass" as const, detail: "The zone is signed and has a DS record at the registry." }
        : { status: "warn" as const, detail: "DNS answers for this domain are not signed.", fix: "Enable DNSSEC at your DNS host and add the DS record at your registrar." }),
    },
  ];
}

function reverseForCymru(ip: string): string {
  if (ip.includes(".")) return `${ip.split(".").reverse().join(".")}.origin.asn.cymru.com`;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  const nibbles = groups.map((g) => g.padStart(4, "0")).join("");
  return `${[...nibbles].reverse().join(".")}.origin6.asn.cymru.com`;
}

/** ASN ownership from Team Cymru's DNS service, falling back to RIPEstat when it does not answer. */
export async function inspectNetwork(ip: string): Promise<NetworkInfo> {
  try {
    return await fromCymru(ip);
  } catch {
    const { data } = await fetchJson<{ data: { resource: string; asns: { asn: number; holder: string }[] } }>(
      `https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(ip)}`
    );
    if (!data.asns.length) throw new Error("the address is not announced by any network");
    return { asn: `AS${data.asns[0].asn}`, asnName: data.asns[0].holder, prefix: data.resource, country: null };
  }
}

async function fromCymru(ip: string): Promise<NetworkInfo> {
  const origin = (await dns.resolveTxt(reverseForCymru(ip)))[0].join("").split("|").map((s) => s.trim());
  const asn = origin[0].split(" ")[0];
  const name = await dns
    .resolveTxt(`AS${asn}.asn.cymru.com`)
    .then((r) => r[0].join("").split("|").pop()?.trim() ?? null, () => null);
  return { asn: `AS${asn}`, asnName: name, prefix: origin[1] || null, country: origin[2] || null };
}

interface RdapDomain {
  events?: { eventAction: string; eventDate: string }[];
  status?: string[];
  entities?: { roles?: string[]; vcardArray?: [string, [string, object, string, unknown][]] }[];
}

export async function inspectRegistration(target: string): Promise<DomainRegistration> {
  const domain = registrableDomain(target);
  const data = await fetchJson<RdapDomain>(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { timeoutMs: 9000 });
  const event = (action: string) => data.events?.find((e) => e.eventAction === action)?.eventDate ?? null;
  const fn = data.entities
    ?.find((e) => e.roles?.includes("registrar"))
    ?.vcardArray?.[1]?.find((f) => f[0] === "fn")?.[3];
  return {
    domain,
    registrar: typeof fn === "string" ? fn : null,
    created: event("registration"),
    expires: event("expiration"),
    status: data.status ?? [],
  };
}
