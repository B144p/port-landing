import "server-only";
import { FRONTEND_VERSION_KEY } from "@/features/frontend-version/keys";

// No fallback: the obvious default (localhost:3000) is also Next's own dev
// port, so a missing API_URL would quietly make this app proxy to itself.
const API_URL = process.env.API_URL || missingEnv("API_URL");
const PROXY_SHARED_SECRET = process.env.PROXY_SHARED_SECRET;

// The page's own read. Short: it runs while visitors still see the last good
// page, and a failed regeneration is simply tried again.
const PAGE_READ_TIMEOUT_MS = 5000;

// One try by the browser's proxy call. The browser's retries cover the rest of a
// cold start.
const PROXY_TIMEOUT_MS = 10_000;

// X-Forwarded-For is only as trustworthy as whatever sits in front of this
// server. Vercel overwrites it at its edge and drops client-sent values, so
// it's safe there (VERCEL=1 is set automatically). Served directly — e.g. a
// bare `next start` — Next.js passes a client-sent header straight through,
// so it's ignored and port-server falls back to this server's own IP. Set
// TRUST_FORWARDED_FOR=true only behind another proxy that sets the header.
const TRUST_FORWARDED_FOR =
  process.env.VERCEL === "1" || process.env.TRUST_FORWARDED_FOR === "true";

/**
 * Server-side read (RSC fetches aren't subject to CORS). No version header,
 * so it never counts as a page view — see proxyGet for the one that does.
 */
export async function backendGet<T>(
  path: string,
  { revalidate = 60 }: { revalidate?: number } = {},
): Promise<T> {
  const read = async () => {
    const res = await fetch(`${API_URL}${path}`, {
      next: { revalidate },
      signal: AbortSignal.timeout(PAGE_READ_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`LINK FAILURE // ${res.status} ${path}`);
    return res.json() as Promise<T>;
  };

  // The signal alone isn't enough: Next.js drops it when it refreshes a stale
  // cached fetch, which is what a page regeneration does. So race a timer too.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timeout after ${PAGE_READ_TIMEOUT_MS} ms ${path}`)),
      PAGE_READ_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([read(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Used by app/api/*\/route.ts handlers — the only fetches a browser can
 * actually trigger. Forwards enough of the visitor's own request that
 * port-server can attribute the view and rate-limit correctly:
 * X-Visitor-Ip + X-Proxy-Secret let port-server's trusted-proxy middleware
 * substitute the visitor's IP for this server's IP (see port-server's
 * trusted-proxy.middleware.ts) so view-count dedupe and rate limiting stay
 * per-visitor instead of collapsing onto Vercel's shared egress IP.
 */
export async function proxyGet(request: Request, path: string): Promise<Response> {
  const headers: Record<string, string> = {
    "X-Frontend-Version": FRONTEND_VERSION_KEY,
  };

  // The LAST entry, not the first: with a proxy that appends rather than
  // overwrites, anything left of the entry it added is client-controlled.
  // This mirrors port-server's own TRUST_PROXY_HOPS: trust exactly the one
  // real hop between the visitor and this app, counted from the end.
  const visitorIp = TRUST_FORWARDED_FOR
    ? request.headers
        .get("x-forwarded-for")
        ?.split(",")
        .map((ip) => ip.trim())
        .filter(Boolean)
        .at(-1)
    : undefined;
  if (visitorIp) headers["X-Visitor-Ip"] = visitorIp;
  if (PROXY_SHARED_SECRET) headers["X-Proxy-Secret"] = PROXY_SHARED_SECRET;

  for (const name of ["user-agent", "accept-language", "referer"]) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }

  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
    return new Response(res.body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") ?? "application/json",
      },
    });
  } catch (err) {
    console.error(`[proxy ${path}] ${reason(err)}`);
    return new Response(JSON.stringify({ message: "LINK FAILURE" }), {
      status: 502,
      headers: { "content-type": "application/json" },
    });
  }
}

// Why a call to port-server failed, for the server log. A refused connection
// has an empty message; its detail is in the error code (ECONNREFUSED).
function reason(err: unknown): string {
  if (err instanceof DOMException && err.name === "TimeoutError") {
    return `timeout after ${PROXY_TIMEOUT_MS} ms`;
  }
  const cause = (err as { cause?: { message?: string; code?: string } }).cause;
  if (cause) return `connection: ${cause.message || cause.code || "unknown"}`;
  return err instanceof Error ? err.message : String(err);
}

function missingEnv(name: string): never {
  throw new Error(`${name} is not set — point it at port-server (see .env.example).`);
}
