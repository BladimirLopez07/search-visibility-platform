import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/csp";
import { googleAuthEnabled, supabasePublishableKey, supabaseUrl } from "@/server/env";
import { COOKIE_OPTIONS } from "@/server/supabase";

/**
 * Per request: sets the Content-Security-Policy (with a fresh script nonce) and refreshes the
 * Supabase session cookie. Not an authorization layer.
 */
export async function proxy(request: NextRequest) {
  const csp = buildCsp({
    nonce: createNonce(),
    isDev: process.env.NODE_ENV === "development",
    supabaseUrl: supabaseUrl(),
    googleAuth: googleAuthEnabled(),
  });
  // Next reads the nonce from the request's CSP header and applies it to its scripts.
  request.headers.set("Content-Security-Policy", csp);
  const next = () => {
    const res = NextResponse.next({ request: { headers: request.headers } });
    res.headers.set("Content-Security-Policy", csp);
    return res;
  };

  let response = next();
  const supabase = createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers?: Record<string, string>) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|monitoring|api/health).*)",
      // Prefetches carry no HTML to protect; skipping them keeps the nonce per page view.
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
