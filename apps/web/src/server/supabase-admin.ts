import { createClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "./env";

/** Supabase Auth Admin API (full access). Call only after requirePlatformAdmin(); never import from client code. */
export function createSupabaseAdminClient() {
  return createClient(supabaseUrl(), supabaseSecretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
}
