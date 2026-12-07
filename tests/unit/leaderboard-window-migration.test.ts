import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(import.meta.dir, "..", "..", "supabase", "migrations");

function migrationSource(): string {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"))
    .join("\n");
}

/**
 * Structural guards for the leaderboard window function.
 *
 * A plpgsql body cannot be type-checked by the JavaScript toolchain and this checkout has no local
 * Postgres to run it against, so these tests pin the properties a broken edit would strand: the
 * function exists once, keeps the canonical response shape, and is granted to authenticated
 * callers only.
 */
describe("community_leaderboard_window migration contract", () => {
  const source = migrationSource();

  test("is defined exactly once so a later migration cannot silently shadow it", () => {
    const definitions = source.match(
      /create or replace function public\.community_leaderboard_window/g,
    );
    expect(definitions?.length).toBe(1);
  });

  test("filters the points ledger by award time instead of ignoring the window", () => {
    const body = source.slice(
      source.indexOf("create or replace function public.community_leaderboard_window"),
    );
    const fn = body.slice(0, body.indexOf("$fn$;", body.indexOf("as $fn$")));
    expect(fn).toContain("l.created_at >= v_since");
    expect(fn).toContain("interval '7 days'");
    expect(fn).toContain("interval '30 days'");
  });

  test("rejects an unknown window rather than silently ranking everything", () => {
    const body = source.slice(
      source.indexOf("create or replace function public.community_leaderboard_window"),
    );
    const fn = body.slice(0, body.indexOf("$fn$;", body.indexOf("as $fn$")));
    expect(fn).toContain("if v_window not in ('week', 'month', 'all') then");
    expect(fn).toContain("'invalid_window'");
  });

  test("keeps the canonical me payload the client reads", () => {
    const body = source.slice(
      source.indexOf("create or replace function public.community_leaderboard_window"),
    );
    const fn = body.slice(0, body.indexOf("$fn$;", body.indexOf("as $fn$")));
    for (const key of ["'level'", "'levelName'", "'nextMinPoints'", "'rank'", "'points'"]) {
      expect(fn).toContain(key);
    }
  });

  test("is not executable by anonymous callers", () => {
    expect(source).toContain(
      "revoke all on function public.community_leaderboard_window(uuid, text) from public;",
    );
    expect(source).toContain(
      "grant execute on function public.community_leaderboard_window(uuid, text) to authenticated;",
    );
  });
});
