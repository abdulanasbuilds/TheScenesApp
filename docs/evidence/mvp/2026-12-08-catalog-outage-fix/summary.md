# Public catalogue outage — diagnosis and fix

**Date:** 8 December 2026 (Atlantic/Reykjavik)
**Scope:** bug diagnosis and fix for the live connected experience on `thescenes.app`. Read-only
reproduction against the hosted project; no hosted mutation was performed in this session.
**Base checkpoint:** `e41a611` ("Correct the community-creator advisor note").

## Symptom

Every public page rendered the degraded notice *"Some content couldn't load — We couldn't reach the
catalogue."* with a **Retry** button. Affected routes observed: `/`, `/explore`, `/search`,
`/pricing`, community pages, category pages. The live server-side payload reported
`dataMode:"supabase-production"`, `configuration.ok:true` and `degraded:["the catalogue"]`, meaning the
account, learning and notification reads all succeeded and only the catalogue read failed.

## Root cause

`CatalogRepository.findVisibleCatalog` read `public.community_memberships` to derive a per-community
member count (introduced by commit `f910a32`). That table intentionally grants nothing to `anon`, so a
signed-out visitor received `42501 permission denied for table community_memberships`. The repository
threw on the error and the throw aborted the whole catalogue read.

Read-only reproduction with the publishable key against `okdzuqgzgnmmbtjxdaci`:

```
[community_memberships] error=42501:permission denied for table community_memberships
                                      | hint:Grant the required privileges ... TO anon;
```

Every other catalogue read returned without error. The generic message came from
`src/features/shared/safe-handler.ts`, which degrades a thrown handler to a named source rather than
surfacing the raw error.

## Change

1. `src/server/repositories/catalog.repository.server.ts`
   - Member counts now come from `public.get_public_community_member_counts(uuid[])` via `rpc(...)`.
   - The lookup is non-fatal: `PGRST202` (function absent during a rolling deploy) or any other error
     falls back to no counts and logs one `catalog_member_counts_unavailable` warning.
   - Nullable `about_body` hardened to `?? undefined`.
2. `db/database.types.ts` — added the `get_public_community_member_counts` function signature.
3. `supabase/migrations/20261208120000_mvp_0031_public_community_member_counts.sql` — new additive
   `SECURITY DEFINER` function returning only an active-member count per community the caller may
   already view; `revoke all ... from public`; `grant execute` to `anon` and `authenticated`.
4. `tests/unit/catalog-member-counts.test.ts` — six tests: the catalogue survives a missing projection;
   the real count is used; the private base table is never read; the migration defines the function
   once, counts only active members, returns no `user_id`, scopes to viewable communities, and grants to
   `anon`/`authenticated`.

## Verification (working tree)

- Read-only live reproduction: failure reproduced, then the fixed repository rendered real data.
- Connected local run (`vite dev --mode staging`) against the live project: `/`, `/explore`, `/search`,
  `/pricing`, `/about`, `/help`, `/become-a-teacher`, `/categories/ai`, `/categories/design`, `/login`,
  `/register`, `/forgot-password`, `/marketplace`, `/communities/anas` all loaded with **no degraded
  banner and no console errors**.
- Invalid community slug `/communities/this-does-not-exist-xyz` rendered the 404 "Scene not found"
  state (the earlier production HTTP 500 was a symptom of the same outage).
- Server log during connected mode showed only the intended fallback
  `{"event":"catalog_member_counts_unavailable","code":"PGRST202"}`.
- `bun run typecheck` (app + scripts): passed.
- `bun run test:unit`: **412 passed, 0 failed** across 34 files.
- `bun run verify:client-boundary`: passed.
- `bun run build`: passed.

## Migration application status

`mvp_0031` is **authored but not applied** to the hosted project. No Supabase MCP, valid CLI access
token or database password was available in the session. The code change is intentionally tolerant of
the function's absence, so the outage is fixed by the code change alone; public member counts read as 0
until the migration is applied.

## References

- `src/server/repositories/catalog.repository.server.ts`
- `db/database.types.ts`
- `supabase/migrations/20261208120000_mvp_0031_public_community_member_counts.sql`
- `tests/unit/catalog-member-counts.test.ts`
- `docs/DECISIONS.md` (ADR-053)
