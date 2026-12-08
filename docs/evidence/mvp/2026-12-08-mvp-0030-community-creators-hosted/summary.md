# MVP 0030 public community creators — hosted application

**Date:** 8 December 2026 (Atlantic/Reykjavik)
**Scope:** founder-authorized application of the additive community-creator migration to the
designated pre-production project. No seed row, real customer data, deployment or provider call was
used.

## Target

- Project: THE SCENES (`okdzuqgzgnmmbtjxdaci`)
- Migration: `mvp_0030_public_community_creators`
  (`supabase/migrations/20261207180000_mvp_0030_public_community_creators.sql`)
- Hosted migration version: `20261208084645`

## Change

The migration adds one read-only function, `public.get_public_community_creators(uuid[])`. It returns
only public profile fields (`handle`, `display_name`, `headline`, `location`, `avatar_url`) for the
creator of each requested community, and only when:

- the community is `published` and the creator profile is `active`;
- the community is `listed`, **or** the caller is signed in and is a member of the community or of its
  workspace.

It is `security definer` with `search_path = ''`, `revoke all ... from public`, and `grant execute` to
`anon` and `authenticated`. No table is created or altered and no existing grant is widened.

## Result

The migration applied successfully. Verification against the hosted catalog confirmed:

- `public.get_public_community_creators(uuid[])` exists, is `security definer`, and pins
  `search_path=""`;
- execute privilege is held by `anon` and `authenticated` only — not `public` and not `service_role`;
- the hosted project now records **30** migration-history entries (0001–0030).

Behavioural check inside a transaction rolled back immediately afterwards:

- as role `anon`, one sampled `published` + `listed` community returned exactly one creator row;
- as role `anon`, sampled `unlisted` communities returned zero rows.

The application reads this function through the caller-bound request client
(`createRequestSupabaseClient`, publishable key plus user cookies), so the `anon`/`authenticated`
grants cover every real caller. The repository already tolerates the function being absent
(`PGRST202`), which keeps a rolling deploy safe.

No seed data, real community, real customer record, deployment or provider request was created.

## Verification after the schema change

On the current `main` working tree (`38d5c4f`):

- `bun run typecheck`: passed;
- `bun run test:unit`: **406 passed, 0 failed** across 33 files (1,088 assertions);
- `bun run verify:client-boundary`: passed;
- `bun run build`: passed;
- `git diff --check`: clean.

Advisors after the change: one new security notice joins the pre-existing set — `get_public_community_creators`
appears in the `anon_security_definer_function_executable` warning, exactly like the existing
`community_public_events` function. It is intentional: the function is `security definer` so it can read
the owner profile, and it returns only six public profile fields for communities the caller may already
view. Reviewer action for both functions is the same — confirm the visibility filter, not revoke access.
The rest of the advisor output is unchanged: leaked-password protection off in Auth, four tables with
multiple permissive policies, unindexed foreign keys and unused indexes.

## References

- `supabase/migrations/20261207180000_mvp_0030_public_community_creators.sql`
- `src/server/repositories/catalog.repository.server.ts`
- `docs/PROJECT-STATUS.md`
- `docs/DECISIONS.md` (ADR-051 hosted-application precedent)
