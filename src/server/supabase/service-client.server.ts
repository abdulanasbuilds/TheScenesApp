import "@tanstack/react-start/server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";
import { getServerEnv } from "../env.server";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";

/**
 * Service-role Supabase client for server-only commerce operations.
 *
 * Fulfilment, refunds, payout transitions and webhook intake must never run with a user session: a
 * buyer must not be able to mark their own order paid. Those database functions are granted to
 * `service_role` only, so this client is the single way to reach them.
 *
 * The service-role key is a server secret. It is never logged, never sent to the browser and never
 * returned in an error. When it is absent this returns `null`, and callers fail closed with a
 * configuration error instead of silently skipping fulfilment.
 */
export function createServiceRoleClient(
  source: RuntimeEnvSource = readRuntimeEnv(),
): SupabaseClient<Database> | null {
  const key = (source.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (key === "") return null;

  const env = getServerEnv(source);
  if (env.dataMode === "fixtures") return null;

  return createClient<Database>(env.supabaseUrl, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

export function hasServiceRoleKey(source: RuntimeEnvSource = readRuntimeEnv()): boolean {
  return (source.SUPABASE_SERVICE_ROLE_KEY ?? "").trim() !== "";
}
