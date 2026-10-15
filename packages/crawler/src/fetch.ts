import type { LookupFunction } from "node:net";
import { Agent, request, type Dispatcher } from "undici";
import { assertUrlAllowed, BlockedAddressError, createGuardedLookup, isBlockedError, type GuardOptions } from "./guard";

export type FetchErrorCode = "timeout" | "unreachable" | "too_large" | "too_many_redirects" | "blocked";
export class FetchError extends Error {
  constructor(
    readonly code: FetchErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "FetchError";
  }
}

export type FetchOptions = GuardOptions & { userAgent: string; timeoutMs?: number; maxBytes?: number; maxRedirects?: number };
export type FetchedResponse = { url: string; finalUrl: string; status: number; contentType: string; headers: Record<string, string>; body: string | null };

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
export const isHtml = (contentType: string) => /^(?:text\/html|application\/xhtml\+xml)/i.test(contentType);

/** One fetcher per crawl: guarded connections, manual redirects, time and size limits. Call close() when done. */
export function createFetcher(opts: FetchOptions) {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const dispatcher = new Agent({
    connect: { lookup: createGuardedLookup(opts) as unknown as LookupFunction, timeout: timeoutMs },
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
  });

  /** `limits.timeoutMs` shortens the time limit for one request (e.g. sitemaps, which must not use up a crawl). */
  async function fetchUrl(input: string, want: "html" | "text" = "html", limits: { timeoutMs?: number } = {}): Promise<FetchedResponse> {
    let current = new URL(input);
    for (let hop = 0; ; hop++) {
      try {
        assertUrlAllowed(current, opts);
      } catch (e) {
        if (e instanceof BlockedAddressError) throw new FetchError("blocked", current.href);
        throw e;
      }
      let res: Dispatcher.ResponseData;
      try {
        res = await request(current, {
          method: "GET",
          dispatcher,
          signal: AbortSignal.timeout(Math.min(limits.timeoutMs ?? timeoutMs, timeoutMs)),
          headers: { "user-agent": opts.userAgent, accept: want === "html" ? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1" : "*/*" },
        });
      } catch (e) {
        throw toFetchError(e);
      }
      const headers = flatten(res.headers as Record<string, string | string[] | undefined>);
      if (REDIRECTS.has(res.statusCode) && headers.location) {
        await res.body.dump();
        if (hop >= maxRedirects) throw new FetchError("too_many_redirects");
        current = new URL(headers.location, current);
        continue;
      }
      const contentType = headers["content-type"] ?? "";
      if (want === "html" && !isHtml(contentType)) {
        await res.body.dump();
        return { url: input, finalUrl: current.href, status: res.statusCode, contentType, headers, body: null };
      }
      const body = await readCapped(res.body, maxBytes);
      return { url: input, finalUrl: current.href, status: res.statusCode, contentType, headers, body };
    }
  }

  return { fetch: fetchUrl, close: () => dispatcher.close() };
}
export type Fetcher = ReturnType<typeof createFetcher>;

async function readCapped(body: Dispatcher.ResponseData["body"], max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const buf = Buffer.from(chunk as Uint8Array);
      size += buf.length;
      if (size > max) {
        body.destroy();
        throw new FetchError("too_large");
      }
      chunks.push(buf);
    }
  } catch (e) {
    throw toFetchError(e);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function toFetchError(e: unknown): FetchError {
  if (e instanceof FetchError) return e;
  if (isBlockedError(e)) return new FetchError("blocked");
  const { name = "", code = "" } = (e ?? {}) as { name?: string; code?: string };
  if (name === "TimeoutError" || name === "AbortError" || /TIMEOUT/.test(code)) return new FetchError("timeout");
  return new FetchError("unreachable", e instanceof Error ? e.message : undefined);
}

function flatten(h: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  return out;
}
