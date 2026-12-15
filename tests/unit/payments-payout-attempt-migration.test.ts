import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

/**
 * Canaries for the two SQL functions the payout path depends on.
 *
 * These are text checks, not execution: this environment has no Postgres. They exist because the
 * ordering of these two functions is the only thing that stops a scheduler outage from paying a
 * creator twice, and a later edit that "tidies" them could remove that quietly.
 */

const sql = readFileSync(
  "supabase/migrations/20261215091000_mvp_0042_payments_settlement.sql",
  "utf8",
);

describe("a payout attempt is recorded before the transfer", () => {
  test("one open payout per workspace is refused, not created", () => {
    expect(sql).toMatch(
      /where workspace_id = p_workspace_id and status in \('pending', 'processing'\)/,
    );
    expect(sql).toContain("'payout_in_flight'");
  });

  test("the same idempotency reference cannot create a second payout", () => {
    expect(sql).toMatch(/commerce_payouts_destination_ref_idx[\s\S]*?\(destination_ref\)/);
    expect(sql).toMatch(/exception when unique_violation then/);
    expect(sql).toContain("'duplicate', true");
  });

  test("an attempt state change follows the documented transitions", () => {
    expect(sql).toMatch(/\('pending',\s*'processing'\),\s*\('pending',\s*'paid'\)/);
    expect(sql).toContain("'invalid_transition'");
  });

  test("a settled payout cannot be re-opened by a late answer", () => {
    expect(sql).toMatch(/if v_payout\.status in \('paid', 'cancelled'\) then/);
  });

  test("both writers are service_role only", () => {
    for (const fn of ["payment_create_payout_attempt", "payment_set_payout_state"]) {
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${fn}\\(`));
      const grants =
        sql.match(new RegExp(`grant execute on function public\\.${fn}\\([^;]*;`, "g")) ?? [];
      expect(grants.length).toBeGreaterThan(0);
      for (const grant of grants) expect(grant).toContain("to service_role");
    }
  });
});
