import net from "node:net";
import tls from "node:tls";
import type { Check, SslCertInfo } from "@/lib/types";
import { publicLookup } from "./net";
import { isPublicIp } from "./target";

const TIMEOUT = 7000;

function connect<T>(target: string, extra: tls.ConnectionOptions, onSecure: (s: tls.TLSSocket) => T): Promise<T> {
  if (net.isIP(target) && !isPublicIp(target)) return Promise.reject(new Error("Non-public address refused"));
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: target,
      port: 443,
      servername: net.isIP(target) ? undefined : target,
      // Inspection must also succeed for broken certificates; validity is read from `authorized`.
      rejectUnauthorized: false,
      lookup: publicLookup,
      ...extra,
    });
    const timer = setTimeout(() => socket.destroy(new Error("Handshake timed out")), TIMEOUT);
    socket.once("secureConnect", () => {
      try {
        resolve(onSecure(socket));
      } catch (err) {
        reject(err);
      } finally {
        socket.destroy();
      }
    });
    socket.on("error", reject);
    socket.once("close", () => {
      clearTimeout(timer);
      reject(new Error("Connection closed during handshake"));
    });
  });
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function inspectTls(target: string, testLegacy: boolean): Promise<SslCertInfo> {
  const [info, legacyProtocols] = await Promise.all([
    connect(target, { ALPNProtocols: ["h2", "http/1.1"] }, (socket) => {
      const cert = socket.getPeerCertificate();
      if (!cert?.valid_to) throw new Error("The server sent no certificate");
      const error = socket.authorizationError as unknown;
      return {
        valid: socket.authorized,
        error: socket.authorized ? null : error instanceof Error ? error.message : String(error ?? "Not trusted"),
        issuer: first(cert.issuer?.O) ?? first(cert.issuer?.CN) ?? "Unknown",
        subject: first(cert.subject?.CN) ?? target,
        validFrom: new Date(cert.valid_from).toISOString(),
        validTo: new Date(cert.valid_to).toISOString(),
        daysRemaining: Math.floor((Date.parse(cert.valid_to) - Date.now()) / 86_400_000),
        protocol: socket.getProtocol() ?? "Unknown",
        cipher: socket.getCipher()?.name ?? "Unknown",
        sans: (cert.subjectaltname ?? "").split(", ").filter((s) => s.startsWith("DNS:")).map((s) => s.slice(4).toLowerCase()),
      };
    }),
    testLegacy ? legacyAccepted(target) : Promise.resolve(null),
  ]);
  return { ...info, legacyProtocols };
}

async function legacyAccepted(target: string): Promise<string[]> {
  const results = await Promise.all(
    (["TLSv1", "TLSv1.1"] as const).map((version) =>
      connect(
        target,
        // Modern OpenSSL refuses these versions unless its security level is lowered for the probe.
        { minVersion: version, maxVersion: version, ciphers: "DEFAULT@SECLEVEL=0" },
        (s) => s.getProtocol()
      ).catch(() => null)
    )
  );
  return results.filter((v): v is string => v !== null);
}

export function tlsChecks(ssl: SslCertInfo | null, failure: string | null): Check[] {
  const base = { category: "security" as const };
  if (!ssl) {
    return [{ ...base, id: "tls", title: "HTTPS available", severity: "critical", status: "fail", detail: `No TLS connection on port 443 (${failure ?? "connection failed"}).`, fix: "Serve the site over HTTPS with a certificate from a public authority." }];
  }
  const checks: Check[] = [
    ssl.valid
      ? { ...base, id: "tls", title: "Certificate trusted", severity: "critical", status: "pass", detail: `Issued by ${ssl.issuer}, and it matches the hostname.` }
      : { ...base, id: "tls", title: "Certificate trusted", severity: "critical", status: "fail", detail: `Browsers will reject this certificate: ${ssl.error}.`, fix: "Install a current certificate that covers this hostname, including the intermediate chain." },
  ];
  if (ssl.valid) {
    checks.push({
      ...base, id: "tls-expiry", title: "Certificate expiry", severity: "medium",
      status: ssl.daysRemaining >= 14 ? "pass" : ssl.daysRemaining >= 7 ? "warn" : "fail",
      detail: `${ssl.daysRemaining} days remaining (expires ${ssl.validTo.slice(0, 10)}).`,
      fix: ssl.daysRemaining >= 14 ? undefined : "Renew now, and check that automatic renewal is working.",
    });
  }
  checks.push({
    ...base, id: "tls-version", title: "Modern TLS version", severity: "medium",
    status: ssl.protocol === "TLSv1.3" ? "pass" : ssl.protocol === "TLSv1.2" ? "warn" : "fail",
    detail: `Negotiated ${ssl.protocol} with ${ssl.cipher}.`,
    fix: ssl.protocol === "TLSv1.3" ? undefined : "Enable TLS 1.3.",
  });
  if (ssl.legacyProtocols) {
    const bad = ssl.legacyProtocols.length > 0;
    checks.push({
      ...base, id: "tls-legacy", title: "Obsolete TLS disabled", severity: "medium",
      status: bad ? "fail" : "pass",
      detail: bad ? `The server still accepts ${ssl.legacyProtocols.join(" and ")}.` : "TLS 1.0 and 1.1 are refused.",
      fix: bad ? "Set the minimum version to TLS 1.2." : undefined,
    });
  }
  return checks;
}
