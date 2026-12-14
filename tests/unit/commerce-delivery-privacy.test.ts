import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(import.meta.dir, "..", "..", "supabase", "migrations");
const HARDENING = join(MIGRATIONS, "20261214200000_mvp_0040_commerce_delivery_privacy.sql");
const REPOSITORY = join(
  import.meta.dir,
  "..",
  "..",
  "src",
  "server",
  "repositories",
  "commerce.repository.server.ts",
);

function allMigrations(): string {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"))
    .join("\n");
}

/**
 * A paid product's delivery location is the thing the buyer pays for, so it must never be reachable
 * before payment. mvp_0037 granted table-wide SELECT on commerce_products to anon and authenticated,
 * which leaked delivery_url/delivery_key for every published product (RLS is row-level, not
 * column-level). This test pins the mvp_0040 fix: column-scoped grants, a null-pinned public
 * projection, and the entitled-buyer function as the only path to the paid delivery. A plpgsql body
 * cannot be type-checked here, so these are structural guards.
 */
describe("commerce delivery privacy (mvp_0040)", () => {
  const migration = readFileSync(HARDENING, "utf8");

  test("withholds the paid delivery columns from anonymous and authenticated callers", () => {
    expect(migration).toContain(
      "revoke select on table public.commerce_products from anon, authenticated;",
    );
    // The re-grant must be column-scoped and must not restore table-wide select.
    expect(migration).not.toMatch(
      /grant\s+select\s+on\s+table\s+public\.commerce_products\s+to\s+(?:anon|authenticated)/i,
    );
    const grantStart = migration.indexOf("grant select (");
    const grantEnd = migration.indexOf(
      ") on table public.commerce_products to anon, authenticated;",
      grantStart,
    );
    expect(grantStart).toBeGreaterThanOrEqual(0);
    expect(grantEnd).toBeGreaterThan(grantStart);
    const grantBlock = migration.slice(grantStart, grantEnd);
    expect(grantBlock).not.toContain("delivery_url");
    expect(grantBlock).not.toContain("delivery_key");
    for (const column of ["title", "price_minor", "currency", "status", "includes"]) {
      expect(grantBlock).toContain(column);
    }
  });

  test("the public projection pins the paid delivery to null", () => {
    const start = migration.indexOf(
      "create or replace function private.commerce_product_public_json",
    );
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = migration.slice(start, migration.indexOf("$$;", start));
    expect(fn).toContain("'deliveryUrl', null");
    expect(fn).toContain("'deliveryKey', null");
    expect(fn).not.toContain("p.delivery_url");
    expect(fn).not.toContain("p.delivery_key");
  });

  test("both public marketplace functions project through the public projection", () => {
    for (const fnName of ["public.list_marketplace_products", "public.get_marketplace_product"]) {
      const start = migration.indexOf(`create or replace function ${fnName}`);
      expect(start).toBeGreaterThanOrEqual(0);
      const fn = migration.slice(start, migration.indexOf("$$;", start));
      expect(fn).toContain("private.commerce_product_public_json");
      expect(fn).not.toMatch(/private\.commerce_product_json\(/);
    }
  });

  test("a buyer still receives their own paid delivery through the entitled-buyer function", () => {
    const source = allMigrations();
    const start = source.indexOf("create or replace function public.list_my_entitlements");
    expect(start).toBeGreaterThanOrEqual(0);
    const fn = source.slice(start, source.indexOf("$$;", start));
    expect(fn).toContain("where e.user_id = v_uid");
    expect(fn).toContain("'deliveryUrl', p.delivery_url");
    expect(fn).toContain("'deliveryKey', p.delivery_key");
  });

  test("the public slug read never asks the database for the paid columns", () => {
    const repo = readFileSync(REPOSITORY, "utf8");
    const start = repo.indexOf("async getPublishedProductBySlug");
    const end = repo.indexOf("async listCreatorProducts", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const fn = repo.slice(start, end);
    expect(fn).not.toContain("delivery_url");
    expect(fn).not.toContain("delivery_key");
  });
});
