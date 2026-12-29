import net from "node:net";
import { domainToASCII } from "node:url";

export class ScanInputError extends Error {}

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv4");
}
// Only 2000::/3 is global unicast; within it, block ranges that embed or tunnel to other addresses.
const globalV6 = new net.BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [addr, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv6");
}

/** True only for addresses on the public internet. Everything else must never be contacted. */
export function isPublicIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  if (family === 6) return globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
  return false;
}

const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
const RESERVED_TLDS = new Set([
  "localhost", "local", "internal", "intranet", "lan", "home", "corp",
  "test", "example", "invalid", "onion", "arpa",
]);

export function parseTarget(raw: string): { target: string; isIp: boolean } {
  const input = raw.trim().toLowerCase();
  if (!input) throw new ScanInputError("Enter a domain or IP address.");
  if (input.length > 2048) throw new ScanInputError("That target is too long.");

  // Bare IPv6 literals are not parseable as a URL host without brackets.
  if (net.isIP(input) === 6) return assertPublic(input);

  let host: string;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(input) ? input : `https://${input}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    // The URL parser also normalises 0x7f.1, 2130706433 and similar into dotted form.
    host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  } catch {
    throw new ScanInputError("Enter a valid domain (example.com) or IP address.");
  }

  if (net.isIP(host)) return assertPublic(host);

  const ascii = domainToASCII(host);
  const labels = ascii.split(".");
  const tld = labels[labels.length - 1];
  if (ascii.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l)) || /^\d+$/.test(tld)) {
    throw new ScanInputError("Enter a valid domain (example.com) or IP address.");
  }
  if (RESERVED_TLDS.has(tld)) {
    throw new ScanInputError("Only public internet targets can be scanned.");
  }
  return { target: ascii, isIp: false };
}

function assertPublic(ip: string) {
  if (!isPublicIp(ip)) throw new ScanInputError("Only public internet targets can be scanned.");
  return { target: ip, isIp: true };
}

const SECOND_LEVEL = new Set(["co", "com", "net", "org", "gov", "ac", "edu", "gen", "firm", "ind", "nic", "res", "or", "ne", "go"]);

/** Good-enough registrable domain: handles example.co.in style suffixes without a full public suffix list. */
export function registrableDomain(host: string): string {
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const isCompound = labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]);
  return labels.slice(isCompound ? -3 : -2).join(".");
}

/** True when host is domain or one of its subdomains. */
export function isWithin(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}
