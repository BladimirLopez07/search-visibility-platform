import { loopbackPortsFromEnv } from "@svp/core";
import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  // Server-only (Auth Admin API). Never expose with a NEXT_PUBLIC_ prefix.
  SUPABASE_SECRET_KEY: z.string().min(1),
  // Cloudflare Turnstile on the public scan form. The site key is public; the secret is server-only.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  APP_STAGE: z.enum(["local", "staging", "production"]).optional(),
  // Local development and CI only (e2e fixture site); ignored unless APP_STAGE=local.
  SCAN_ALLOW_LOOPBACK_PORTS: z.string().optional(),
  NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Validates the environment; the error lists variable names only, never their values. */
export function parseServerEnv(env: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((i) => String(i.path[0])))];
    throw new Error(`Missing or invalid environment variables: ${names.join(", ")}. See .env.example.`);
  }
  return result.data;
}

let cached: ServerEnv | undefined;
/** Called once at server start (src/instrumentation.ts) so a misconfigured deploy fails immediately. */
export const serverEnv = (): ServerEnv => (cached ??= parseServerEnv(process.env));

export const supabaseUrl = () => serverEnv().NEXT_PUBLIC_SUPABASE_URL;
export const supabasePublishableKey = () => serverEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const googleAuthEnabled = () => serverEnv().NEXT_PUBLIC_GOOGLE_AUTH_ENABLED;
export const supabaseSecretKey = () => serverEnv().SUPABASE_SECRET_KEY;
export const turnstileSiteKey = () => serverEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const turnstileSecretKey = () => serverEnv().TURNSTILE_SECRET_KEY;
/** Strict Turnstile checks (hostname, action, no testing keys) everywhere except APP_STAGE=local. */
export const turnstileStrict = () => serverEnv().APP_STAGE !== "local";
export const scanLoopbackPorts = () => loopbackPortsFromEnv(serverEnv().APP_STAGE, serverEnv().SCAN_ALLOW_LOOPBACK_PORTS);
