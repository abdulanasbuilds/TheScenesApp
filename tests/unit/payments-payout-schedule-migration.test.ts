import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Canary checks for the additive payout-schedule migration.
 *
 * The applied settlement migration stays untouched; this later migration must redefine
 * `payment_save_payout_schedule` so a creator-facing save cannot rewrite platform-controlled policy
 * columns. These are static checks on the SQL, matching the style of the other migration canaries.
 */

const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "supabase", "migrations");
const SETTLEMENT_MIGRATION = "20261215091000_mvp_0042_payments_settlement.sql";
const SCHEDULE_MIGRATION = "20261215092000_mvp_0043_payments_payout_schedule_platform_fields.sql";

const stripComments = (source: string) =>
  source
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

const raw = readFileSync(join(MIGRATIONS_DIR, SCHEDULE_MIGRATION), "utf8");
const sql = stripComments(raw);
const applied = stripComments(readFileSync(join(MIGRATIONS_DIR, SETTLEMENT_MIGRATION), "utf8"));

function scheduleFunction(source: string): string {
  const match = source.match(
    /create or replace function public\.payment_save_payout_schedule[\s\S]*?\$\$;/,
  );
  expect(match).not.toBeNull();
  return match?.[0] ?? "";
}

function conflictUpdate(body: string): string {
  const match = body.match(/on conflict \(workspace_id\) do update set([\s\S]*?)returning s\.id/);
  expect(match).not.toBeNull();
  return match?.[1] ?? "";
}

describe("payout schedule migration is additive and ordered", () => {
  test("the new migration sorts after the applied settlement migration", () => {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    expect(files.indexOf(SETTLEMENT_MIGRATION)).toBeGreaterThanOrEqual(0);
    expect(files.indexOf(SCHEDULE_MIGRATION)).toBeGreaterThan(files.indexOf(SETTLEMENT_MIGRATION));
  });

  test("the applied settlement migration still owns its original function body", () => {
    const body = scheduleFunction(applied);
    expect(body).toMatch(/platform_minimum_minor = excluded\.platform_minimum_minor/);
  });

  test("money-moving configuration stays service_role only", () => {
    const signature =
      "uuid, uuid, text, integer, integer, bigint, bigint, integer, bigint, boolean, integer, boolean, uuid";
    expect(sql).toContain(
      `revoke all on function public.payment_save_payout_schedule(${signature}) from public;`,
    );
    expect(sql).toContain(
      `grant execute on function public.payment_save_payout_schedule(${signature}) to service_role;`,
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.payment_save_payout_schedule\([^)]*\) to (authenticated|anon);/,
    );
  });
});

describe("a creator save cannot rewrite platform policy", () => {
  const body = scheduleFunction(sql);
  const update = conflictUpdate(body);

  test("creator-controlled fields are updated", () => {
    for (const assignment of [
      /destination_id = coalesce\(excluded\.destination_id, s\.destination_id\)/,
      /cadence = excluded\.cadence/,
      /weekday = excluded\.weekday/,
      /day_of_month = excluded\.day_of_month/,
      /active = excluded\.active/,
    ]) {
      expect(update).toMatch(assignment);
    }
  });

  test("platform and admin policy fields are preserved on conflict", () => {
    for (const column of [
      "platform_minimum_minor",
      "provider_minimum_minor",
      "withdrawal_fee_bps",
      "withdrawal_fee_flat_minor",
      "requires_admin_approval",
      "max_attempts",
    ]) {
      expect(update).not.toMatch(new RegExp(`${column}\\s*=`));
      expect(body).toMatch(
        new RegExp(
          `insert into private\\.payment_payout_schedules[\\s\\S]*?${column}|${column}[\\s\\S]*?coalesce\\(p_${column}`,
        ),
      );
    }
  });

  test("automatic cadences keep the unverified destination guard", () => {
    expect(body).toMatch(/v_cadence <> 'manual'/);
    expect(body).toMatch(/d\.verified/);
    expect(body).toContain("'destination_unverified'");
    expect(body).toContain("'destination_required'");
  });

  test("a destination must belong to the workspace", () => {
    expect(body).toMatch(/d\.workspace_id = p_workspace_id/);
    expect(body).toContain("'destination_not_found'");
  });
});
