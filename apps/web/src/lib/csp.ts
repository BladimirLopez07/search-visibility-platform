/** Content-Security-Policy for page responses (set per request in src/proxy.ts). */
export type CspOptions = { nonce: string; isDev: boolean; supabaseUrl: string; googleAuth: boolean };

export function buildCsp({ nonce, isDev, supabaseUrl, googleAuth }: CspOptions): string {
  const formTargets = ["'self'", new URL(supabaseUrl).origin, ...(googleAuth ? ["https://accounts.google.com"] : [])];
  const directives = [
    "default-src 'self'",
    // Next applies the nonce to its own scripts; React needs eval only for dev tooling.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (base-ui, input-otp, Sonner) can't carry a nonce; a nonce here would disable 'unsafe-inline'.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // Supabase is only called from the server; Sentry reports through the same-site /monitoring tunnel.
    "connect-src 'self'",
    // Cloudflare Turnstile (public scan form) renders in an iframe; its script is loaded by our own trusted code ('strict-dynamic').
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    // Without JavaScript, the Google sign-in form redirects through Supabase Auth to Google.
    `form-action ${formTargets.join(" ")}`,
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}

export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
