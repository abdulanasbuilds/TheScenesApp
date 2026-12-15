import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Canary checks over the migration SQL.
 *
 * The local database gate (`bun run db:test`) needs Docker and the Supabase CLI, which are not available
 * on every machine, so the rules that must hold in the database are also asserted against the SQL
 * source. These checks do not prove the SQL runs; they prove the stated invariants are still written
 * down, and they fail loudly if a later edit removes a guard.
 */

const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "supabase", "migrations");
const LEDGER_MIGRATION = "20261215090000_mvp_0041_payments_ledger.sql";

function readMigration(name: string): string {
  return readFileSync(join(MIGRATIONS_DIR, name), "utf8");
}

/** SQL without comments, so a rule cannot be satisfied by a comment alone. */
function statements(sql: string): string {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
}

/** Every dotted audit action quoted in a piece of SQL. */
function actionsIn(sql: string): Set<string> {
  return new Set([...sql.matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)].map((match) => match[1]));
}

describe("the ledger migration exists and is ordered last", () => {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  test("the ledger migration is present", () => {
    expect(files).toContain(LEDGER_MIGRATION);
  });

  test("the payments migrations apply after everything they extend", () => {
    const index = files.indexOf(LEDGER_MIGRATION);
    expect(index).toBeGreaterThan(
      files.indexOf("20261214180000_mvp_0038_commerce_payout_destinations.sql"),
    );
    // Later payments migrations must sort after the ledger, which creates the vocabulary they reuse.
    for (const file of files.slice(index)) {
      expect(file.startsWith("20261215") || file.startsWith("20261216")).toBe(true);
    }
  });
});

describe("ledger invariants are enforced in the database, not only in code", () => {
  const sql = statements(readMigration(LEDGER_MIGRATION));

  test("a journal must have at least two lines", () => {
    expect(sql).toMatch(/v_lines < 2/);
    expect(sql).toMatch(/payment_ledger_journal_too_short/);
  });

  test("a journal must balance exactly", () => {
    expect(sql).toMatch(/v_debits <> v_credits/);
    expect(sql).toMatch(/payment_ledger_journal_unbalanced/);
  });

  test("balance is checked by a deferred constraint trigger, after all lines are inserted", () => {
    expect(sql).toMatch(/create constraint trigger payment_ledger_lines_balanced/i);
    expect(sql).toMatch(/deferrable initially deferred/i);
  });

  test("amounts must be positive integers in minor units", () => {
    expect(sql).toMatch(
      /constraint payment_ledger_lines_amount_positive check \(amount_minor > 0\)/,
    );
    expect(sql).toMatch(/bigint/);
  });

  test("posted journals and lines cannot be updated or deleted", () => {
    expect(sql).toMatch(/create trigger payment_ledger_journals_immutable/i);
    expect(sql).toMatch(/create trigger payment_ledger_lines_immutable/i);
    expect(sql).toMatch(/payment_ledger_immutable/);
  });

  test("only the collections flag may be updated on a journal", () => {
    expect(sql).toMatch(/collections_cleared_at/);
    expect(sql).toMatch(/old\.collections_cleared_at is null/);
  });

  test("only service_role may post a journal", () => {
    expect(sql).toMatch(
      /grant execute on function public\.payment_post_journal\([^)]*\) to service_role;/,
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.payment_post_journal[^;]*to authenticated/,
    );
  });

  test("every money-moving function is security definer with an empty search path", () => {
    // `json_uuid` is a pure validator, not a data accessor: it has no definer rights and is not exposed.
    const functions = sql
      .split("create or replace function ")
      .slice(1)
      .map((chunk) => chunk.slice(0, chunk.indexOf("$$;") + 3))
      // `json_uuid` and `payment_ledger_account_code` are pure validators: no definer rights, no table access.
      .filter(
        (fn) =>
          !fn.startsWith("private.json_uuid") &&
          !fn.startsWith("private.payment_ledger_account_code") &&
          // Triggers run with the privileges of the statement that fired them; a trigger function must
          // never become a definer back door around the grants it is guarding.
          !fn.includes("returns trigger"),
      );
    expect(functions.length).toBeGreaterThan(2);
    for (const fn of functions) {
      expect(fn).toMatch(/security definer/);
      expect(fn).toMatch(/set search_path = ''/);
    }
  });

  test("posting requires a request id, which is the idempotency guard", () => {
    expect(sql).toMatch(/if p_request_id is null then\s*raise exception 'request_id_required'/);
  });

  test("a duplicate journal key is refused instead of posted twice", () => {
    expect(sql).toMatch(/constraint payment_ledger_journals_key_unique unique \(journal_key\)/);
    expect(sql).toMatch(/duplicate_journal/);
  });

  test("a caller-supplied id is validated before it is cast to uuid", () => {
    expect(sql).toMatch(/create or replace function private\.json_uuid/);
    expect(sql).toMatch(/private\.json_uuid\(v_line -> 'ownerId'\)/);
    expect(sql).not.toMatch(/\(v_line ->> 'ownerId'\)::uuid/);
  });

  test("client roles can only read their own workspace", () => {
    expect(sql).toMatch(/list_workspace_ledger_accounts/);
    expect(sql).toMatch(
      /private\.is_workspace_member\(p_workspace_id, array\['owner', 'admin', 'editor', 'viewer'\]\)/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.list_workspace_ledger_accounts\(uuid\) to authenticated;/,
    );
  });

  test("the audit vocabulary is extended without dropping an existing action", () => {
    const vocabulary = sql.slice(sql.indexOf("audit_events_action_values"));
    const added = actionsIn(vocabulary);
    const previousSql = statements(
      readFileSync(join(MIGRATIONS_DIR, "20261214170000_mvp_0037_commerce.sql"), "utf8"),
    );
    const previous = actionsIn(
      previousSql.slice(previousSql.indexOf("audit_events_action_values")),
    );

    // Nothing is removed: every action an earlier writer used is still allowed.
    for (const action of previous) expect(added.has(action)).toBe(true);
    for (const action of [
      "payments.payout.sent",
      "payments.refund.processed",
      "payments.dispute.answered",
      "payments.reconciliation.run",
      "payments.restriction.cleared",
      "payments.subscription.cancelled",
    ]) {
      expect(added.has(action)).toBe(true);
    }
  });
});

describe("hosted migrations have not been applied from this branch", () => {
  test("the feature-coverage note still stops at mvp_0040", () => {
    const coverage = readFileSync(
      join(import.meta.dir, "..", "..", "docs", "FEATURE-COVERAGE.md"),
      "utf8",
    );
    if (coverage.includes("mvp_0041")) {
      // Applying a migration to a hosted environment is a separately approved action. If this fails,
      // the approval must be recorded in docs/DECISIONS.md before the note is changed.
      const decisions = readFileSync(
        join(import.meta.dir, "..", "..", "docs", "DECISIONS.md"),
        "utf8",
      );
      expect(decisions).toMatch(/mvp_0041/);
    }
  });
});
