# Live sessions, structured learning, public homepages and centralized notifications

**Status:** implemented, and migrations **applied to THE SCENES Supabase project `okdzuqgzgnmmbtjxdaci`**
on 14 December 2026 on founder authorization. Each migration was first validated inside a rolled-back
transaction, then applied. Hosted migration history now records 35 entries (0001–0035).

This pass closes the product gaps named in the creator-experience brief without introducing a second
community, course or notification system. It extends the structures that already exist.

## What was added

### 1. Public community homepage

- The public page now renders the creator's **community rules/guidelines**, a **membership
  requirements** block, the community's **published public courses** (with a module/lesson count) and
  a **Share community** action (Web Share API with clipboard fallback).
- Rules are stored in a new `communities.rules` column, written by `creator_update_community_rules`
  and surfaced through the public catalogue (`connectedCommunitySchema.rules`).
- The page continues to work for unauthenticated visitors; it never exposes member-only data.

### 2. Live sessions on external providers

Sessions are the existing `events` table, extended in place — not a parallel calendar.

- `events` gains `provider`, `visibility`, `duration_minutes`, `members_only`,
  `registration_required`, `reminder_offsets` and `recording_url`.
- Providers: Zoom, Google Meet, YouTube Live, Microsoft Teams and a generic external link. Native
  The Scenes Live exists as a value but is **not selectable** and is labelled "not available yet".
- Lifecycle: `draft`, `scheduled`, `live`, `cancelled`, `completed`.
- Caller-bound commands `creator_save_live_session`, `creator_set_live_session_status` and
  `creator_delete_live_session` are manager-scoped and audit-logged. A non-draft session on a public
  community requires a real `https://` meeting link; the product never claims to have created the room.
- The connected creator event editor now chooses a hosting platform, visibility, status and reminder
  policy, and saves online sessions through the live-session command. `community_public_events`
  excludes members-only sessions and never returns the meeting link to anonymous callers.

### 3. Structured learning

Course modules/lessons/outcomes/resources, enrolment, per-lesson completion and drip release already
existed (Phase 3A). This pass does not duplicate them; the public community page now exposes the
published curriculum summary so a visitor sees what the classroom contains before joining.

### 4. Centralized in-app notifications

- The notification `type` vocabulary is widened to the full activity set (community, membership,
  course, session, social, account, platform).
- One reusable, preference-aware, de-duplicated emitter (`private.emit_notification`) replaces
  per-feature inserts. It never fails the business write.
- New triggers raise notifications for: a new member (to workspace managers), a reply (to the post
  author), a reaction (to the post author) and a published course (to active members). The existing
  audit-driven `community.joined` / `course.enrolled` mappings now route through the emitter.
- The notification centre gained **category filters** (Community / Learning / Product) and a
  **Dismiss** action. Mark read, mark all read, pagination and the unread badge are unchanged.
- No routine notification uses Resend. The only email path remains Supabase Auth custom SMTP for
  account confirmation/recovery; the application runtime sends no notification email.

### 5. Membership requests and decisions

- A `pending` `community_memberships` row is the request; a `pending` row grants no access (every
  membership-gated helper still requires `status = 'active'`).
- `request_community_membership` stores the request, the optional message and the screening answers,
  validates required questions, and audits `community.membership_requested`.
- `creator_list_membership_requests` (moderator-scoped) and `creator_decide_membership_request`
  approve (→ active) or decline (→ left), audit the decision, and notify the requester.
- The public community page uses `get_my_community_membership` to show Join / Request to join /
  Request pending, and routes invite/private communities through the request command.
- The creator dashboard gains a **Membership requests** panel with approve/decline.
- Managers receive a `membership_request` notification; requesters receive `membership_approved` /
  `membership_rejected`.

### 6. Browser push and scheduled reminders

- Web Push (P4-S6) is unchanged and still off until separately approved keys and deployment exist.
- A durable `private.scheduled_notification_jobs` queue schedules 24 h / 1 h / 15 min reminders for
  each session's active members. The dedupe key includes the session id, start instant, offset and
  recipient, so a retried job cannot double-notify; rescheduling clears pending jobs and re-enqueues,
  and cancelling clears them.
- `public.dispatch_due_notification_jobs(p_limit)` is `service_role`-only, claims due jobs with
  `for update skip locked`, and marks each sent exactly once. The existing scheduled dispatcher Worker
  calls it on the same cron as Web Push, and needs only `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`
  (no VAPID key), so reminders work even while push delivery is disabled.

## Migrations

Applied to THE SCENES (`okdzuqgzgnmmbtjxdaci`):

- `20261214120000_mvp_0032_live_sessions.sql` → version `20261214055750`
- `20261214130000_mvp_0033_scheduled_notifications.sql` → version `20261214055802`
- `20261214140000_mvp_0034_public_community_by_slug.sql` → version `20261214055850`
- `20261214150000_mvp_0035_membership_requests.sql` → version `20261214055903`

Both are additive and follow the Phase 3A / MVP conventions: `security definer`, empty `search_path`,
`auth.uid()` derived internally, null `request_id` rejected, no client insert/update/delete grants,
bounded results and audit events for sensitive writes.

### Visibility and direct links

`get_public_community_by_slug(slug)` returns only a **published** community's public identity columns
(name, tagline, description, privacy, visibility, category, images, About, keywords, rules) for an
anonymous caller — never members, posts, courses, emails or meeting links. The public storefront falls
back to this read when a slug is not in the anonymous catalogue, so unlisted and private communities
reached through a direct link render a homepage while discovery stays limited to listed communities.

## Verification

- `node ./node_modules/typescript/bin/tsc --noEmit` (app and `tsconfig.scripts.json`): pass.
- `bun test tests/unit`: **348 passed, 0 failed** (27 files), including the new
  `tests/unit/mvp-live-sessions-notifications.test.ts`, `tests/unit/mvp-membership-requests.test.ts`
  and `tests/unit/public-route-ssr.test.ts`.
- `bun run build`: pass.
- Repo-wide ESLint: pass (the previous 82k errors came from ESLint crawling generated Wrangler
  bundles; `.wrangler`, `.tanstack` and scratch probe folders are now ignored).

### Hosted verification (THE SCENES, 14 December 2026)

- Migration history: **35 entries**, including `mvp_0032`–`mvp_0035`.
- Schema probes: all 10 new functions exist; 7 new `events` columns, `communities.rules`, 4 new
  membership columns, the private reminder-jobs table, 6 new triggers and the owner-only dismiss
  policy are present.
- Grants: `authenticated` may call `creator_save_live_session` (true), `anon` may not (false),
  `service_role` may call `dispatch_due_notification_jobs` (true), `anon` may call
  `get_public_community_by_slug` (true).
- Rolled-back scenario: creating a scheduled session enqueued **3 pending reminder jobs** and
  produced **1 session notification**.
- Rolled-back dispatcher test: first run `processed: 1`, second run `processed: 0`, exactly **1**
  notification and **1** sent job — idempotent.
- Unauthenticated boundary: `request_community_membership`, `creator_decide_membership_request` and
  `creator_list_membership_requests` return `not_authenticated`; `get_my_community_membership`
  returns `status: null`.
- Advisors: only the intentional anon `SECURITY DEFINER` public reads are flagged; no new criticals.

## Deployment (14 December 2026)

- GitHub `main`: `6f88488` (feature work) then `eec4550` (SSR fix).
- Cloudflare Worker `thescenesapp` serves `https://thescenes.app` and
  `https://thescenesapp.abdulanas.workers.dev`. The active version is
  `4b3bc0b1-205e-4435-8b3b-c7f383a36e21` (GitHub-connected build at 10:13 UTC, after the SSR fix);
  the manual deploy `fce1dfb3-6656-44f1-870e-6ad52d9fa366` carried the same code.
- Cloudflare Worker `thescenes-push-dispatcher` version `b9bcaefc-f7da-4c54-8265-eb0fa0107ad1`
  with cron `*/1 * * * *`. Without its Supabase secrets it no-ops safely; it is deployed so setting
  the secrets is the only remaining step.
- Production smoke test: `/` 200; `/explore` 200 after its query-parameter redirect;
  `/categories/{ai,design,web-product,business-freelancing,content}` 200; unknown community,
  `/c/*`, category and creator URLs return **404** with the designed not-found page.

### SSR bug found and fixed by the deployment smoke test

`loadCatalogForRoute` was wrapped in `createClientOnlyFn`. Route loaders run on the server for the
initial document request, so every catalogue-backed route (`/communities/:slug`, all `/c/:id`
surfaces, `/categories/:slug`, `/creators/:handle`) threw
`createClientOnlyFn() functions can only be called on the client` and returned HTTP 500. The wrapper
was unnecessary because `captureCatalogue()` already returns `undefined` when `window` is absent.
The loader is now a normal async function; `tests/unit/public-route-ssr.test.ts` guards against a
client-only route-loader helper returning.

## Remaining configuration (founder-side)

1. **Set the dispatcher secrets** on the already-deployed Worker:
   `wrangler secret put SUPABASE_URL -c wrangler.push-dispatcher.jsonc` and
   `wrangler secret put SUPABASE_SERVICE_ROLE_KEY -c wrangler.push-dispatcher.jsonc`.
   Until then the cron runs and no-ops; no reminders are delivered.
2. **Web Push** additionally needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
   `PUSH_SUBSCRIPTION_ENCRYPTION_KEY` and `PUSH_DELIVERY_ENABLED=true`.
3. **Publish the first community.** The hosted catalogue currently has 0 communities, so the
   connected community homepage, request-to-join and session flows await real content. The 404 and
   catalogue-backed SSR paths are verified in production.

## Known remaining gaps

- **Native The Scenes Live** remains a future provider and is not offered as operational.
- **Concurrent redesign in the shared working tree:** another session changed the marketing sections
  and several routes. Its own direction (removing the `eyebrow`/`pill` props) is completed so the
  whole tree typechecks again; the rest of that redesign is left untouched.
