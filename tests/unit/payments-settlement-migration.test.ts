import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Canary checks for the settlement migration.
 *
 * These assert the rules that must hold in the database are still written down in the SQL. They do not
 * execute the migration; the local database gate does that when Docker and the Supabase CLI exist.
 */

const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "supabase", "migrations");
const SETTLEMENT_MIGRATION = "20261215091000_mvp_0042_payments_settlement.sql";

const raw = readFileSync(join(MIGRATIONS_DIR, SETTLEMENT_MIGRATION), "utf8");
const sql = raw
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");

describe("orders remain the single order of record", () => {
  test("fulfilment is extended in place, never duplicated", () => {
    expect(sql).toMatch(/create or replace function public\.commerce_fulfill_order/);
    expect(
      sql.match(/create (?:or replace )?function public\.commerce_fulfill_order/g),
    ).toHaveLength(1);
    expect(sql).toMatch(/p_provider_fee_minor bigint default null/);
    // A replay must not look like a fresh activation.
    expect(sql).toMatch(/returning activation_request_id into v_activation_id/);
    expect(sql).toMatch(
      /revoke all on function public\.commerce_fulfill_order\(uuid, text, text, bigint, bigint\) from public;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.commerce_fulfill_order\(uuid, text, text, bigint, bigint\) to service_role;/,
    );
  });

  test("no second order or payment table is introduced", () => {
    const created = [...sql.matchAll(/create table (?:public|private)\.(\w+)/g)].map(
      (match) => match[1],
    );
    expect(created.length).toBeGreaterThan(9);
    for (const table of created) {
      expect(table).not.toBe("orders");
      expect(table).not.toBe("payments");
      expect(table.startsWith("commerce_orders")).toBe(false);
      expect(table.startsWith("payments_")).toBe(false);
      expect(
        table.startsWith("payment_") || table === "commerce_orders" || table === "commerce_payouts",
      ).toBe(true);
    }
  });

  test("existing commerce tables are extended, not duplicated", () => {
    expect(sql).toMatch(
      /alter table public\.commerce_orders\s+add column if not exists settlement_method/,
    );
    expect(sql).toMatch(/alter table public\.commerce_payouts\s+add column if not exists attempt/);
    expect(sql).toMatch(/add column if not exists charges_disclosed_at/);
    expect(sql).toMatch(/add column if not exists refund_policy_kind/);
  });
});

describe("the platform fee is no longer invented", () => {
  test("begin_commerce_checkout refuses a product without a settlement configuration", () => {
    expect(sql).toMatch(/create or replace function public\.begin_commerce_checkout/);
    expect(sql).toMatch(/settlement_not_configured/);
    expect(sql).toMatch(/private\.payment_effective_settlement_config\(p_product_id\)/);
  });

  test("a direct split needs a verified provider account before an order exists", () => {
    expect(sql).toMatch(/provider_account_not_verified/);
    expect(sql).toMatch(/from private\.payment_provider_accounts a[\s\S]*?a\.status = 'verified'/);
    expect(sql).toMatch(/create trigger payment_settlement_configs_split_guard/);
    expect(sql).toMatch(/settlement_config_requires_verified_provider_account/);
  });

  test("the checkout audit entry uses an action the vocabulary allows", () => {
    expect(sql).toMatch(/'commerce\.order\.created'/);
    expect(sql).toMatch(
      /insert into private\.audit_events \(actor_id, action, target_type, target_id, request_id, metadata\)/,
    );
    // Every audit insert in this migration must supply a request id, because the column is not nullable.
    const inserts = sql.match(/insert into private\.audit_events \([^)]*\)/g) ?? [];
    expect(inserts.length).toBeGreaterThan(3);
    for (const insert of inserts) expect(insert).toContain("request_id");
  });
});

describe("settlement configuration is constrained", () => {
  test("commission, fee disclosure and holding window have bounds", () => {
    expect(sql).toMatch(/commission_bps between 0 and 9000/);
    expect(sql).toMatch(/processing_fee_bps between 0 and 1000/);
    expect(sql).toMatch(/holding_days between 0 and 90/);
    expect(sql).toMatch(/processing_fee_mode = 'absorbed' or processing_fee_bps > 0/);
  });

  test("only one workspace default exists, and one configuration per product", () => {
    expect(sql).toMatch(/payment_settlement_configs_product_unique unique \(product_id\)/);
    expect(sql).toMatch(/create unique index payment_settlement_configs_workspace_default_idx/);
  });

  test("a saved configuration cannot undercut the plan it is sold on", () => {
    expect(sql).toMatch(/create or replace function private\.payment_plan_floor_bps/);
    expect(sql).toMatch(/when 'studio' then 200/);
    expect(sql).toMatch(/when 'creator' then 500/);
    expect(sql).toMatch(/else 1000/);
    expect(sql).toMatch(
      /coalesce\(p_commission_bps, 1000\) < private\.payment_plan_floor_bps\(coalesce\(p_plan_code, 'free'\)\)/,
    );
    expect(sql).toContain("'below_plan_floor'");
    expect(sql).toMatch(
      /coalesce\(p_commission_bps, 1000\) > private\.payment_commission_ceiling_bps\(\)/,
    );
  });

  test("the viewer-facing plan floor and the database floor are the same numbers", async () => {
    const { PLAN_COMMISSIONS } = await import("../../src/server/payments/commission-policy");
    const floor = sql.match(/function private\.payment_plan_floor_bps[\s\S]*?\$\$;/)?.[0] ?? "";
    expect(floor.length).toBeGreaterThan(0);
    for (const [code, plan] of Object.entries(PLAN_COMMISSIONS)) {
      expect(floor).toContain(`when '${code}' then ${plan.commissionBps}`);
    }
    // An unknown plan is never cheaper than the strictest known one.
    const floors = Object.values(PLAN_COMMISSIONS).map((plan) => plan.commissionBps);
    expect(floor).toContain(`else ${Math.max(...floors)}`);
  });

  test("a contradictory settlement pair is refused, not resolved silently", () => {
    expect(sql).toMatch(
      /p_settlement_method = 'direct_split' and coalesce\(p_processing_fee_mode, 'absorbed'\) = 'absorbed'/,
    );
    expect(sql).toContain("'fee_mode_conflict'");
    expect(sql).toContain("'invalid_settlement_method'");
  });

  test("a quote's totals must add up in the database itself", () => {
    expect(sql).toMatch(/total_minor = base_minor \+ customer_fee_minor/);
    expect(sql).toMatch(
      /constraint payment_checkout_quotes_expiry check \(expires_at > issued_at\)/,
    );
  });
});

describe("refunds cannot exceed what was paid", () => {
  test("the reserved amount is computed from the refunds that still count", () => {
    expect(sql).toMatch(/create or replace function private\.payment_refunds_reserved/);
    expect(sql).toMatch(/state in \('requested', 'approved', 'processing', 'refunded'\)/);
  });

  test("the request function refuses an over-refund and records who asked", () => {
    expect(sql).toMatch(/v_reserved \+ p_amount_minor > v_order\.amount_minor/);
    expect(sql).toMatch(/exceeds_remaining/);
    expect(sql).toMatch(
      /grant execute on function public\.payment_request_refund\([^)]*\) to service_role;/,
    );
  });

  test("a refund state change must follow the documented transitions", () => {
    expect(sql).toMatch(/\('requested', 'approved'\), \('requested', 'refused'\)/);
    expect(sql).toMatch(/invalid_transition/);
    expect(sql).toMatch(
      /grant execute on function public\.payment_set_refund_state\([^)]*\) to service_role;/,
    );
  });
});

describe("payout scheduling is idempotent", () => {
  test("one run per schedule and window, enforced by a unique constraint", () => {
    expect(sql).toMatch(
      /constraint payment_payout_runs_window_unique unique \(schedule_id, window_key\)/,
    );
  });

  test("a schedule's cadence fields must agree with its cadence", () => {
    expect(sql).toMatch(/cadence = 'weekly' and weekday between 1 and 7 and day_of_month is null/);
    expect(sql).toMatch(
      /cadence = 'monthly' and weekday is null and day_of_month between 1 and 28/,
    );
  });

  test("a payout fee can never take the whole payout", () => {
    expect(sql).toMatch(/fee_minor >= 0 and fee_minor < amount_minor/);
    expect(sql).toMatch(/withdrawal_fee_bps between 0 and 2500/);
  });
});

describe("provider-led KYC and disputes", () => {
  test("a provider account is verified only with a timestamp", () => {
    expect(sql).toMatch(/\(status = 'verified'\) = \(verified_at is not null\)/);
  });

  test("disputes are unique per provider dispute id", () => {
    expect(sql).toMatch(
      /constraint payment_disputes_unique unique \(provider, provider_dispute_id\)/,
    );
    expect(sql).toMatch(/responses_used <= max_responses/);
  });

  test("restrictions are scoped and recorded, not silently applied", () => {
    expect(sql).toMatch(/scope in \('payouts', 'checkout', 'refunds', 'all'\)/);
    expect(sql).toMatch(
      /constraint payment_ledger_restrictions_target check \(workspace_id is not null or buyer_id is not null\)/,
    );
  });
});

describe("privileges follow the money", () => {
  test("money-moving functions are service_role only", () => {
    for (const fn of [
      "payment_record_order_charge",
      "payment_request_refund",
      "payment_set_refund_state",
      "payment_set_provider_account_status",
      "payment_save_quote",
      "payment_record_dispute",
      "payment_set_dispute_state",
      "payment_create_restriction",
      "payment_clear_restriction",
      "payment_save_payout_destination",
      "payment_save_payout_schedule",
      "payment_record_payout_run",
      "payment_save_reconciliation",
    ]) {
      const grant = new RegExp(
        `grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`,
      );
      expect(sql).toMatch(grant);
      expect(sql).not.toMatch(
        new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to authenticated;`),
      );
    }
  });

  test("creator-configuration functions are caller-bound, not service-role", () => {
    for (const fn of ["payment_save_settlement_config", "payment_save_provider_account"]) {
      const grant = new RegExp(
        `grant execute on function public\\.${fn}\\([^)]*\\) to authenticated;`,
      );
      expect(sql).toMatch(grant);
      expect(sql).not.toMatch(
        new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to (anon|service_role);`),
      );
    }
  });

  test("every new table lives in the private schema", () => {
    const publicTables = [...sql.matchAll(/create table public\.(\w+)/g)].map((match) => match[1]);
    expect(publicTables).toEqual([]);
  });
});

describe("the audit vocabulary still only grows", () => {
  test("every action the ledger migration allowed is still allowed here", () => {
    const ledger = readFileSync(
      join(MIGRATIONS_DIR, "20261215090000_mvp_0041_payments_ledger.sql"),
      "utf8",
    );
    const actionsIn = (text: string) =>
      new Set([...text.matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)].map((match) => match[1]));
    const previous = actionsIn(ledger.slice(ledger.indexOf("audit_events_action_values")));
    const added = actionsIn(sql.slice(sql.indexOf("audit_events_action_values")));
    expect(previous.size).toBeGreaterThan(20);
    for (const action of previous) expect(added.has(action)).toBe(true);
  });
});
