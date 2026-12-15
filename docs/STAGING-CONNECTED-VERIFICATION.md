# Staging connected verification (15 December 2026)

This records the first time the **hosted connected** browser suite was actually executed
end to end against a real Supabase stack, and the state it left behind.

## Environment

- Hosted Supabase project: `okdzuqgzgnmmbtjxdaci` (THE SCENES, pre-production/staging).
- Deployed app: `https://thescenesapp.abdulanas.workers.dev` (reads the project above).
- Runner: local Playwright, `VITE_DATA_MODE=supabase-staging`,
  `PLAYWRIGHT_BASE_URL=https://thescenesapp.abdulanas.workers.dev`.

The staging database was **empty** (0 communities, 0 courses, 0 products). The connected
suite expects the deterministic catalogue, so the committed `supabase/seed.sql` was applied
to the staging project through the Supabase MCP (idempotent, `on conflict do nothing`).

## Seeded rows (staging only)

Applied from `supabase/seed.sql`:

| Table | Rows | Fixed IDs |
| --- | --- | --- |
| `auth.users` | 3 catalogue actors (`.invalid`, no password/identity) | `10000000-…-000{1,2,3}` |
| `profiles` | 3 (created by the `auth.users` trigger, catalogue fields filled) | same |
| `workspaces` | 3 | `20000000-…-000{1,2,3}` |
| `workspace_memberships` | 3 | `a0000000-…-000{1,2,3}` |
| `categories` | 5 | `30000000-…-000{1..5}` |
| `communities` | 2 (`product-design-studio`, `ai-builders-guild`) | `40000000-…-000{1,2}` |
| `community_categories` | 3 | — |
| `courses` | 2 | `50000000-…-000{1,2}` |
| `course_outcomes` | 6 | `60000000-…` |
| `course_modules` | 4 | `70000000-…` |
| `lessons` | 7 | `80000000-…` |
| `lesson_contents` | 7 | — |
| `lesson_resources` | 4 | `90000000-…` |

No learner account, membership, message, order or entitlement was created.

## Result

`e2e/connected-public.spec.ts` — **12 passed / 0 failed** (desktop, tablet, mobile):

- real catalogue and public community metadata render from the hosted database;
- an anonymous visitor cannot change membership (sent to sign in; no `/_serverFn/` POST);
- a public lesson preview is visible while protected lesson content stays locked;
- private community child content is concealed.

Two assertions in the spec were stale and were corrected to match the real app (they had never
run because the suite is skipped outside `supabase-staging`):

1. `/explore` lists a community in both the ranked activity list and the community grid, so the
   heading locator now takes the first match (strict-mode ambiguity, not missing data).
2. An anonymous join is handled client-side by a redirect to `/login`
   (`src/routes/communities/$communityId.tsx`, `requestMembership`), so no server mutation is
   issued. The server-side `not_authenticated` denial for an authenticated-but-unauthorised
   caller remains covered by `supabase/tests/0003_rls_matrix_test.sql` and `0005_commands_test.sql`.

## Blocked: real-time and live-session hosted suites

`e2e/connected-realtime.spec.ts` and `e2e/connected-live-sessions.spec.ts` are gated to
`VITE_DATA_MODE=supabase-local` and drive the **real signup flow**, expecting an account to be
signed in immediately (`e2e/helpers.ts`, `registerConnectedUser`).

They cannot run against hosting as configured:

- The staging project requires **email confirmation** (signup returns no session).
- Email sending **is** configured (ADR-043): the auth log shows a real send attempt —
  `gomail: could not send email 1: 550 "Invalid 'to' field. Please use our testing email address
  instead of domains like 'example.com'"`. The provider rejects test domains (`example.com`,
  and by extension `test.invalid`), which is correct provider behaviour, not a product bug.

Consequently a `@test.invalid` signup cannot get an immediate session, so these two suites are
skipped rather than run hosted. To run them end to end, either:

- turn **off** "Confirm email" for the staging project (Auth → Providers → Email) and re-run with
  the gates relaxed to allow `supabase-staging`; or
- start the local Supabase stack (Docker/Podman) and run them in `supabase-local` mode, which is
  what the suites were written for.

Neither is possible from the available tooling here (no auth-config tool; no Docker/Podman), so
this is a manual step for the founder. The product code path is correct: `auth.service.server.ts`
returns `confirmationRequired: true` when no session is issued, and `register.tsx` shows
"Check your email".

## Removing the staging seed

The seed uses fixed IDs, so it can be reversed with a single delete in FK order:

```sql
delete from public.lesson_resources where id::text like '90000000-%';
delete from public.lesson_contents where lesson_id::text like '80000000-%';
delete from public.lessons          where id::text like '80000000-%';
delete from public.course_modules   where id::text like '70000000-%';
delete from public.course_outcomes  where id::text like '60000000-%';
delete from public.courses          where id::text like '50000000-%';
delete from public.community_categories
  where community_id::text like '40000000-%';
delete from public.communities      where id::text like '40000000-%';
delete from public.categories       where id::text like '30000000-%';
delete from public.workspace_memberships where id::text like 'a0000000-%';
delete from public.workspaces       where id::text like '20000000-%';
delete from auth.users              where id::text like '10000000-%';  -- cascades profiles
```
