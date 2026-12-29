import type { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { runScan } from "@/lib/scanner";
import { parseTarget, ScanInputError } from "@/lib/scanner/target";
import type { ScanEvent, ScanMode } from "@/lib/types";

export const maxDuration = 60;

const SCANS_PER_MINUTE = Number(process.env.SCANS_PER_MINUTE) || 6;
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_SCANS) || 10;
let running = 0;

/** Streams newline-delimited ScanEvent objects: real stage progress, then the result. */
export async function POST(request: NextRequest) {
  let parsed: ReturnType<typeof parseTarget>;
  let mode: ScanMode;
  try {
    const body: unknown = await request.json();
    const { target, mode: rawMode } = (body ?? {}) as Record<string, unknown>;
    if (typeof target !== "string") throw new ScanInputError("Enter a domain or IP address.");
    parsed = parseTarget(target);
    mode = rawMode === "Full Vendor Audit" ? "Full Vendor Audit" : "Quick Scan";
  } catch (err) {
    return Response.json({ error: err instanceof ScanInputError ? err.message : "Invalid request." }, { status: 400 });
  }

  // The last hop is the one added by our own proxy; earlier entries are supplied by the client.
  const ip = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
  const wait = rateLimit(ip, SCANS_PER_MINUTE);
  if (wait > 0) {
    return Response.json({ error: `Too many scans. Try again in ${wait} seconds.` }, { status: 429, headers: { "Retry-After": String(wait) } });
  }
  if (running >= MAX_CONCURRENT) {
    return Response.json({ error: "The scanner is busy. Try again in a few seconds." }, { status: 503, headers: { "Retry-After": "10" } });
  }

  running++;
  const cancelled = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ScanEvent) => {
        if (!cancelled.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const result = await runScan(parsed, mode, send, AbortSignal.any([request.signal, cancelled.signal]));
        send({ type: "result", result });
      } catch (err) {
        if (!(err instanceof ScanInputError) && !request.signal.aborted) console.error("Scan failed", err);
        send({ type: "error", message: err instanceof ScanInputError ? err.message : "The scan could not be completed. Try again." });
      } finally {
        running--;
        if (!cancelled.signal.aborted) controller.close();
      }
    },
    cancel() {
      cancelled.abort();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
