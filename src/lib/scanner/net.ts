import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net, { type LookupFunction } from "node:net";
import zlib from "node:zlib";
import { isPublicIp } from "./target";

export const USER_AGENT =
  process.env.SCANNER_USER_AGENT || "Mozilla/5.0 (compatible; SiteScanner/1.0)";

const MAX_BODY = 2 * 1024 * 1024;

/**
 * DNS lookup used for every connection to a scanned host. Because the check runs on the exact
 * address the socket connects to, DNS rebinding cannot swap in an internal address afterwards.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { family: options.family, hints: options.hints, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const safe = addresses.filter((a) => isPublicIp(a.address));
    if (safe.length === 0) {
      return callback(new Error(`${hostname} does not resolve to a public address`), "", 0);
    }
    if (options.all) return callback(null, safe);
    callback(null, safe[0].address, safe[0].family);
  });
};

export interface FetchedPage {
  url: string;
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  /** Every URL visited, starting with the requested one. */
  chain: string[];
  timeMs: number;
}

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  timeMs: number;
}

function requestOnce(url: URL, signal: AbortSignal, accept: string): Promise<RawResponse> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return Promise.reject(new Error("Unsupported protocol"));
  }
  // Non-default ports would let a redirect turn the scanner into a port prober.
  if (url.port) return Promise.reject(new Error("Non-standard port refused"));
  // Node skips `lookup` for IP literals, so they are checked here.
  if (net.isIP(host) && !isPublicIp(host)) {
    return Promise.reject(new Error("Non-public address refused"));
  }

  return new Promise((resolve, reject) => {
    const started = performance.now();
    const options: https.RequestOptions = {
      lookup: publicLookup,
      signal,
      // Certificate problems are reported by the TLS stage; the page is still worth auditing.
      rejectUnauthorized: false,
      agent: false,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: accept,
        "Accept-Language": "en",
        "Accept-Encoding": "gzip, deflate, br",
      },
    };
    const req = (url.protocol === "https:" ? https : http).request(url, options, (res) => {
      const timeMs = Math.round(performance.now() - started);
      const encoding = res.headers["content-encoding"];
      const decoder =
        encoding === "gzip" || encoding === "x-gzip"
          ? zlib.createGunzip()
          : encoding === "deflate"
            ? zlib.createInflate()
            : encoding === "br"
              ? zlib.createBrotliDecompress()
              : null;
      const stream = decoder ? res.pipe(decoder) : res;
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks), timeMs });

      stream.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        // Counted after decompression, so a compressed bomb is cut off too.
        if (size >= MAX_BODY) {
          finish();
          req.destroy();
        }
      });
      stream.on("end", finish);
      stream.on("error", reject);
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

export interface FetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  accept?: string;
  signal?: AbortSignal;
}

/** Fetch a page from an untrusted host: public addresses only, checked on every redirect hop. */
export async function fetchPage(rawUrl: string, opts: FetchOptions = {}): Promise<FetchedPage> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 9000);
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
  const accept = opts.accept ?? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  const chain: string[] = [];
  let url = new URL(rawUrl);

  for (let hop = 0; ; hop++) {
    url.hash = "";
    chain.push(url.href);
    const res = await requestOnce(url, signal, accept);
    const location = res.headers.location;
    if (res.status >= 300 && res.status < 400 && location && hop < (opts.maxRedirects ?? 5)) {
      url = new URL(location, url);
      continue;
    }
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(res.headers)) {
      if (value !== undefined) headers[key] = Array.isArray(value) ? value.join(", ") : value;
    }
    return {
      url: url.href,
      status: res.status,
      headers,
      setCookies: res.headers["set-cookie"] ?? [],
      body: res.body.toString("utf8"),
      chain,
      timeMs: res.timeMs,
    };
  }
}

/** Query a fixed, trusted intelligence API. */
export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const { timeoutMs = 8000, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...rest.headers },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** Run tasks with bounded concurrency, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}
