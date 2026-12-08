import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CatalogRepository } from "../../src/server/repositories/catalog.repository.server";

/**
 * The connected catalogue must never disappear because a secondary read (the public member count)
 * failed. Membership rows are private, so the count comes from a SECURITY DEFINER projection; before
 * that migration is applied, or if it errors, discovery must still render.
 */

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";

function tableRows(): Record<string, unknown[]> {
  return {
    categories: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "AI",
        slug: "ai",
        blurb: "Agents",
        accent_hue: 246,
      },
    ],
    community_categories: [],
    communities: [
      {
        id: COMMUNITY_ID,
        slug: "first-scene",
        name: "First Scene",
        tagline: "Learn together",
        description: "A real published community.",
        privacy: "public",
        join_policy: "open",
        accent_hue: 246,
        languages: ["en"],
        published_at: "2026-11-01T09:00:00.000Z",
        cover_url: null,
        icon_url: null,
        logo_url: null,
        about_body: null,
        keywords: [],
      },
    ],
    courses: [],
    course_modules: [],
    lessons: [],
    course_outcomes: [],
    lesson_contents: [],
    lesson_resources: [],
    profiles: [],
  };
}

type RpcResult = { data: unknown; error: unknown };
type RpcImpl = (name: string, args: unknown) => RpcResult | Promise<RpcResult>;

function makeClient(rpc: RpcImpl) {
  const tables = tableRows();
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const result = { data: rows, error: null };
      const awaitable = Promise.resolve(result) as Promise<typeof result> & {
        order: () => Promise<typeof result>;
      };
      awaitable.order = () => Promise.resolve(result);
      return { select: () => awaitable };
    },
    rpc: (name: string, args: unknown) => Promise.resolve(rpc(name, args)),
  };
}

describe("catalog member counts", () => {
  test("keeps the catalogue when the member-count projection is missing", async () => {
    // A rolling deploy can run the app before the additive migration lands (PGRST202).
    const repo = new CatalogRepository(
      makeClient((name) =>
        name === "get_public_community_member_counts"
          ? { data: null, error: { code: "PGRST202", message: "function not found" } }
          : { data: [], error: null },
      ) as never,
    );

    const catalog = await repo.findVisibleCatalog();
    expect(catalog.communities).toHaveLength(1);
    expect(catalog.communities[0]?.memberCount).toBe(0);
  });

  test("uses the real active-member count and never reads the private base table", async () => {
    let baseTableRead = false;
    const client = makeClient((name) =>
      name === "get_public_community_member_counts"
        ? { data: [{ community_id: COMMUNITY_ID, active_member_count: 3 }], error: null }
        : { data: [], error: null },
    );
    const originalFrom = client.from.bind(client);
    (client as { from: typeof client.from }).from = (table: string) => {
      if (table === "community_memberships") baseTableRead = true;
      return originalFrom(table);
    };

    const catalog = await new CatalogRepository(client as never).findVisibleCatalog();
    expect(baseTableRead).toBe(false);
    expect(catalog.communities[0]?.memberCount).toBe(3);
  });
});

const MIGRATIONS = join(import.meta.dir, "..", "..", "supabase", "migrations");

describe("get_public_community_member_counts migration contract", () => {
  const source = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"))
    .join("\n");

  test("is defined exactly once", () => {
    const definitions = source.match(
      /create or replace function public\.get_public_community_member_counts/g,
    );
    expect(definitions?.length).toBe(1);
  });

  test("counts only active members and never returns who joined", () => {
    const body = source.slice(
      source.indexOf("create or replace function public.get_public_community_member_counts"),
    );
    const fn = body.slice(0, body.indexOf("$$;"));
    expect(fn).toContain("m.status = 'active'");
    expect(fn).toContain("group by m.community_id");
    expect(fn).not.toContain("user_id");
  });

  test("scopes counts to communities the caller may already view", () => {
    const body = source.slice(
      source.indexOf("create or replace function public.get_public_community_member_counts"),
    );
    const fn = body.slice(0, body.indexOf("$$;"));
    expect(fn).toContain("c.discoverability = 'listed'");
    expect(fn).toContain("private.is_community_member");
  });

  test("is executable by anon and authenticated callers", () => {
    expect(source).toContain(
      "grant execute on function public.get_public_community_member_counts(uuid[]) to anon, authenticated;",
    );
  });
});
