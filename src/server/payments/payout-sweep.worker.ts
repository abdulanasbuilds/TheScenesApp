import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";
import { payoutCreator } from "../payments/payments-wiring.server";

/**
 * The scheduled-payout sweep.
 *
 * A creator chooses daily, weekly or monthly payouts. Something has to notice that a window has opened
 * and pay everyone who is due, without a person remembering. That is this Worker: a Cloudflare cron
 * trigger calls `scheduled()` once a day, it lists the workspaces whose schedule says "today", and it
 * asks the payout orchestrator to pay each one.
 *
 * Three properties matter more than the code being short:
 *
 *   1. **It is off until someone turns it on.** Without `PAYMENTS_PAYOUTS_ENABLED=true` the sweep
 *      sends nothing at all. Turning it on is a separate, deliberate decision from connecting payments.
 *   2. **A tick that runs twice pays once.** Every step — claiming the window, creating the payout,
 *      sending the transfer — is guarded in the database, so a retried tick or a second Worker instance
 *      cannot send the same money again.
 *   3. **One creator's problem never stops the others.** A refused payout is recorded and the sweep
 *      moves on; the creator sees the plain-English reason on their earnings page.
 */

type SweepEnv = Readonly<Record<string, string | undefined>>;
type ExecutionContext = Readonly<{ waitUntil(promise: Promise<unknown>): void }>;

/** Cloudflare allows a small number of concurrent outgoing requests per Worker; stay well below it. */
const MAX_PARALLEL_WORKSPACES = 4;

export type SweepSummary = Readonly<{
  considered: number;
  paid: number;
  blocked: number;
  skipped: number;
  failed: number;
  detail: string;
}>;

export function payoutsEnabled(env: SweepEnv): boolean {
  return (env.PAYMENTS_PAYOUTS_ENABLED ?? "").trim().toLowerCase() === "true";
}

/**
 * The workspaces with an active schedule whose cadence can fall due today.
 *
 * The database decides which are genuinely due (the orchestrator re-checks the window), so this is only
 * the candidate list. Manual schedules are excluded on purpose: those run when the creator asks.
 */
async function listCandidateWorkspaces(
  client: ReturnType<typeof createClient<Database>>,
): Promise<string[]> {
  const { data, error } = await client
    .from("payment_payout_schedules")
    .select("workspace_id, cadence, active")
    .eq("active", true)
    .in("cadence", ["daily", "weekly", "monthly"]);
  if (error) throw new Error(`payout_sweep_schedule_read_failed: ${error.message}`);
  const seen = new Set<string>();
  for (const row of (data ?? []) as { workspace_id: string | null }[]) {
    if (typeof row.workspace_id === "string") seen.add(row.workspace_id);
  }
  return [...seen];
}

/** Run the sweep and return what it did, so a log line or a health check can report it. */
export async function runPayoutSweep(env: SweepEnv): Promise<SweepSummary> {
  if (!payoutsEnabled(env)) {
    return Object.freeze({
      considered: 0,
      paid: 0,
      blocked: 0,
      skipped: 0,
      failed: 0,
      detail: "Scheduled payouts are switched off (PAYMENTS_PAYOUTS_ENABLED is not true).",
    });
  }

  const url = (env.SUPABASE_URL ?? "").trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (url === "" || serviceKey === "") {
    return Object.freeze({
      considered: 0,
      paid: 0,
      blocked: 0,
      skipped: 0,
      failed: 0,
      detail: "The payout sweep needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    });
  }

  // The orchestrator reads its own configuration through the normal runtime environment, which in a
  // Worker is `process.env` populated from the bound vars and secrets.
  const client = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const workspaces = await listCandidateWorkspaces(client);

  let paid = 0;
  let blocked = 0;
  let skipped = 0;
  const failed = 0;

  for (let index = 0; index < workspaces.length; index += MAX_PARALLEL_WORKSPACES) {
    const batch = workspaces.slice(index, index + MAX_PARALLEL_WORKSPACES);
    const results = await Promise.all(
      batch.map(async (workspaceId) => {
        try {
          return await payoutCreator(workspaceId);
        } catch (error) {
          // One workspace's failure is logged and left for the next tick; the others still run.
          console.error("payout_sweep_workspace_failed", {
            workspaceId,
            message: error instanceof Error ? error.message : "unknown",
          });
          return { outcome: "blocked" as const, amountMinor: 0, detail: "Sweep error." };
        }
      }),
    );
    for (const result of results) {
      if (result.outcome === "paid") paid += 1;
      else if (result.outcome === "blocked" || result.outcome === "needs_approval") blocked += 1;
      else skipped += 1;
    }
  }

  return Object.freeze({
    considered: workspaces.length,
    paid,
    blocked,
    skipped,
    failed,
    detail: `Checked ${workspaces.length} payout schedule(s).`,
  });
}

export default {
  async fetch(): Promise<Response> {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  },
  scheduled(_controller: unknown, env: SweepEnv, context: ExecutionContext): void {
    context.waitUntil(
      runPayoutSweep(env).then((summary) => {
        console.log("payout_sweep_complete", summary);
      }),
    );
  },
};
