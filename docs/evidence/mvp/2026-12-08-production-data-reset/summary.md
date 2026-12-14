# Production data reset — 8 December 2026

**Date:** 8 December 2026 (Atlantic/Reykjavik)
**Scope:** destructive reset of the connected production database `okdzuqgzgnmmbtjxdaci`, performed on
explicit founder authorization (the founder chose "full reset").
**Method:** Supabase MCP (`execute_sql`), one transaction, dependency-ordered deletes.

## What existed before

- 1 auth user: `abdulanassofficial@gmail.com` — the founder's own account (created 2026-12-04,
  confirmed).
- Owned data: 1 profile, 1 workspace (+ 1 membership), 1 community (`anas`), 2 courses, 1 post, 1
  comment, 2 member-points rows, 1 onboarding row.
- `storage.objects` held no rows (no uploaded files).

## Deletion order

`community_post_comments` → `community_posts` → post reactions / action completions / categories →
`member_points_ledger` → `user_onboarding` → `community_memberships` and membership
answers/questions/links/levels/rewards → `community_categories` → course enrollments / lesson
completions → lesson resources / contents / lessons / modules / outcomes → event rsvps / events →
notifications / notification preferences → `courses` → `communities` → `workspace_memberships` →
`workspaces` → `profiles` → `auth.users`.

This order respects the `ON DELETE RESTRICT` foreign keys (`courses.instructor_id`,
`workspaces.created_by`, `workspace_memberships.user_id`, `community_memberships.user_id`,
`community_categories.community_id`, `course_enrollments.*`). A single blind `delete from auth.users`
would have failed on those constraints. The whole sequence ran inside one transaction.

## Verified after

The following all report **0 rows**: `auth.users`, `public.profiles`, `public.workspaces`,
`public.workspace_memberships`, `public.communities`, `public.community_memberships`,
`public.courses`, `public.community_posts`, `public.community_post_comments`,
`public.member_points_ledger`, `public.user_onboarding`, `public.notifications`, `storage.objects`.

Live checks on `thescenes.app`:

| Route               | Result                                     |
| ------------------- | ------------------------------------------ |
| `/`                 | 200, no degraded banner, no `anas` content |
| `/explore`          | 200, no degraded banner                    |
| `/search`           | 200, no degraded banner                    |
| `/communities/anas` | 404 (community removed)                    |

## Consequence

The founder's account was deleted, so nobody can sign in until a new account is registered at
`/register`. The public catalogue is genuinely empty (no communities, courses or categories) — the
intended fresh state. Member counts and course counts therefore read 0.
