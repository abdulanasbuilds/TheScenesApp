# The Scenes — Current Project Status

**Last updated:** 14 December 2026
**Current stage:** public launch of the connected production experience on `thescenes.app`, on explicit
founder authorization and with Wave 5 capacity/recovery evidence deferred (ADR-041). Phase 4 P4-S6
Web Push is implemented code/local (ADR-050) and its additive schema is applied to the hosted project
(ADR-051); runtime delivery, keys and deployment remain separately gated. P4-S7 (R2) remains not
approved.
**Production status:** live against THE SCENES Supabase project `okdzuqgzgnmmbtjxdaci`; the catalogue is
real and currently empty — the account and content were reset to zero on founder authorization
(8 December 2026).

This is the one current plain-English checkpoint. Plans, audits and evidence files preserve history,
but their old status paragraphs do not override this page, `AGENTS.md` or accepted ADRs.

## Sandbox learning, messaging and business-tools slices — 14 December 2026

Working from the five product pillars in the founder's request, two further **local sandbox** slices
were added on top of the existing commerce sandbox, plus documentation/verification clean-up. These
are **fixture/preview surfaces only** and sit explicitly inside the current contract: they use
deterministic sample data that a visitor must load on purpose, store state in `localStorage`, and say
on the page that nothing is stored on a server, sent to another person or charged.

- **Learning assessments and certificates (P3).** A new `src/features/assessments` slice adds
  multiple-choice quizzes, deterministic scoring, pass thresholds, attempt history and automatically
  issued certificates. Learner routes `/assessments` and `/assessments/$quizId`; certificate routes
  `/certificates` and `/certificates/$code`; a creator workspace at `/dashboard/assessments` to build,
  publish and unpublish quizzes and to review attempts and issued certificates. The course is
  presented as a "learning path"; drip is already handled by the existing lesson viewer.
- **Course discussions (P3).** A new `src/features/discussions` slice attaches a discussion board to
  each course learning path. Learner routes `/discussions` (searchable board with per-course groups,
  pinned threads and a composer) and `/discussions/$postId` (thread with replies). A creator workspace
  at `/dashboard/discussions` pins helpful threads, removes posts or replies, and reviews learner
  reports. A learner can report a post or a single reply with a reason and a note; the report lands in
  the creator review queue where it can be dismissed (content stays up) or removed (content is taken
  down and the report closed). Posts and reports are stored in the browser only and every surface says
  so.
- **Community direct messaging (P2).** A new `src/features/messaging` slice adds a two-pane inbox at
  `/messages` and `/messages/$conversationId`: conversation list with search and unread indicators,
  threads, a composer, and a new-conversation dialog. A sandbox notice states messages are stored in
  the browser only and never delivered.
- **Monetisation completion (P1).** The commerce sandbox now also sells **single lessons**
  (`ProductKind: "lesson"`) and **communities** (`ProductKind: "community"`), including a free
  community that shows "Free" instead of a misleading `GH₵0` (`priceLabel`). The sample business
  carries a lesson and a free/paid community so per-lesson and community sales are exercised end to
  end in the browser tests.
- **Sandbox library and entitlements (P1).** A new `/library` and `/library/$slug` surface unlocks
  exactly what the order ledger says was paid for. Access is derived from orders (`libraryItems`,
  `hasProductAccess`) rather than stored separately, so a purchase and its access can never disagree:
  abandoned checkouts never unlock, a paid order unlocks every item on it, and a full refund keeps the
  purchase history but revokes access. The amount shown as paid is the order total allocated to the
  line, so a coupon discount is reflected rather than showing the pre-discount list price. The
  analytics "Top products" revenue uses the same discount- and refund-aware line amount, so it matches
  the revenue chart, and the "net earnings / net after fees" figures subtract the creator share
  reversed by refunds (using recorded refund entries when available) so they are no longer overstated. The checkout receipt links straight into the library, and the creator overview now
  shows a live sandbox snapshot (gross/net, orders, customers, attempts, replies) instead of a
  "coming soon" placeholder.
- **Feature coverage matrix.** `docs/FEATURE-COVERAGE.md` maps every item in the five pillars to its
  implementation location and its test evidence, and names the remaining server-dependent gaps.
- **Navigation.** The member shell gained Assessments, Discussions, Messages (with an unread badge)
  and My library; the mobile bottom bar keeps five primary destinations. The creator workspace gained
  Assessments and Discussions entries.
- **Verification.** `bun run typecheck`, `bun run lint`, `bun run verify:client-boundary`, the full unit
  suite (**526 tests, 0 fail** — including new assessment, messaging, discussion report and library
  tests) and `bun run build` all pass. The full Playwright suite passes locally (**121 passed, 23
  skipped, 0 failed** across desktop, tablet and mobile), including `e2e/assessments.spec.ts`,
  `e2e/messaging.spec.ts`, `e2e/discussions.spec.ts` (5 tests, including learner report → creator
  review) and the commerce suite (8 tests, including the library unlock/refund case).
- **Stale test fix.** Two `critical-flows` tests still asserted a landing-page search box and
  "No communities yet" copy that no longer exist; they were corrected to the real landing and search
  copy (`/search?q=agent` empty catalogue, landing hero). They had been failing before this slice.
- **Boundary.** No real payment processing, production webhook, provider account, server-side
  certificate/attempt store, message delivery or email is introduced. These features are not part of
  the live `thescenes.app` production surface until a later, separately approved server slice.

## Live sessions, reminders and membership requests shipped — 14 December 2026

On founder authorization, migrations `mvp_0032`–`mvp_0035` were validated inside rolled-back
transactions and then applied to THE SCENES (`okdzuqgzgnmmbtjxdaci`). Hosted migration history is now
35 entries. The application was pushed to `main` and deployed to Cloudflare.

- **Schema:** live-session columns and creator RPCs, a private scheduled-notification queue with an
  idempotent dispatcher function, a public community-by-slug read for direct links, and community
  membership request/approve/decline commands.
- **Product:** provider/visibility/reminder controls in the session editor, community rules and
  published courses on the public homepage, Join / Request to join / pending states, a creator
  membership-request panel, and notification category filters plus dismissal.
- **Deployment:** `main` at `eec4550`; Worker `thescenesapp` (active version
  `4b3bc0b1-205e-4435-8b3b-c7f383a36e21`, GitHub-connected build) serves `thescenes.app`; Worker
  `thescenes-push-dispatcher` version `b9bcaefc-f7da-4c54-8265-eb0fa0107ad1` runs every minute.
- **Verification:** 348 unit tests, TypeScript, repo-wide ESLint and the production build pass.
  Production smoke: `/`, `/explore` and all `/categories/*` return 200; unknown community, `/c/*`,
  category and creator URLs return 404 with the designed not-found page.
- **Fixed during deployment:** `loadCatalogForRoute` was wrapped in `createClientOnlyFn`, which made
  every catalogue-backed route return HTTP 500 on its initial server render. It is now a normal async
  loader, with a regression test.
- **Remaining founder-side:** set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` on
  `thescenes-push-dispatcher` so reminders fire (Web Push also needs VAPID keys and
  `PUSH_DELIVERY_ENABLED=true`); publish the first community, because the hosted catalogue is still
  empty and the connected community/request flows therefore have no content to exercise.

## Feedback moved to a Notion command center — 8 December 2026 (ADR-054)

The feedback channel now files each submission as a page in a private Notion database. The GitHub
adapter (`src/server/feedback/github-issues.server.ts`), the `github` provider and its env contract are
removed; the `memory` local-preview provider remains the default. The server-side Notion adapter
(`src/server/feedback/notion.server.ts`) creates pages, de-duplicates by a `submissionId` marker in
Internal Notes, retries transient Notion failures a bounded number of times, classifies errors without
leaking status codes, and reports success only after Notion confirms a page id.

The workspace is provisioned for the founder (private, under his own account):

- **Command center:** https://app.notion.com/p/43078319323c81c9a505ec990c28423d
- **Master database:** https://app.notion.com/p/43078319323c81a0b736fc0dbe7bbf8e (data source
  `43078319-323c-81dc-b4d8-000b9600a641`) with all 20 properties, 13 saved views, 5 templates and a
  Dashboard child page of native linked views/charts. It is intentionally empty — no fabricated rows.

**Status:** implemented, verified and deployed to production on 8 December 2026 on founder authorization.
`bun run typecheck` and `bun run lint` are clean locally, the full unit suite passes (419 tests, 30 of them
for feedback), `bun run build` succeeds, and the fixture Playwright suite passes locally (61 passed, 23
skipped). GitHub Actions run 86 (`9924e76`) is green. The push to `main` triggered the GitHub-connected
Cloudflare Workers build; the resulting deployment (`85fbf575`, 100% of traffic, 16:15 UTC) serves the new
form on `thescenes.app/help`. The Cloudflare check-run badge on that commit is stale/incorrect — deployments
were created for every push — so trust the deployment list, not the badge.

**Live submission is still awaiting credentials:** the founder must create a Notion internal integration,
share the database with it, and set `NOTION_API_KEY` + `NOTION_DATABASE_ID` as Worker secrets/variables,
then set `FEEDBACK_PROVIDER=notion`. Until then the deployed Worker keeps `FEEDBACK_PROVIDER=memory` and
the form honestly reports `Channel unavailable`. The privacy-policy wording that should mention feedback
handling is not updated: that legal work exists only on the unreviewed `feature/legal-policy-center`
branch and is deliberately not on `main`. See `docs/NOTION_FEEDBACK_SETUP.md`,
`docs/NOTION_FEEDBACK_ARCHITECTURE.md` and `docs/NOTION_FEEDBACK_OPERATIONS.md`.

## Public catalogue outage and fix — 8 December 2026

The live product (`thescenes.app`) showed _"Some content couldn't load — We couldn't reach the
catalogue"_ on every public page. Cause: commit `f910a32` made the public catalogue read the private
`community_memberships` table to compute member counts; anonymous visitors have no read privilege,
Postgres returned `42501`, and the throw aborted the whole catalogue read.

Fix (ADR-053): member counts now come from a new `SECURITY DEFINER` count function
(`get_public_community_member_counts`) and that lookup can no longer fail the catalogue — a missing or
erroring count degrades to zero. The additive migration `mvp_0031` is **applied** to
`okdzuqgzgnmmbtjxdaci` (recorded as `20261208111744_mvp_0031_public_community_member_counts` via the
Supabase MCP); the function exists as `SECURITY DEFINER` with a pinned empty `search_path`, granted to
`anon` and `authenticated` only. The one existing community has no members, so counts read as 0.
Verified in the working tree: typecheck, 412 unit tests, client-boundary, build, and a connected local
run against the live project with no degraded banner and no console errors. Evidence:
`docs/evidence/mvp/2026-12-08-catalog-outage-fix/summary.md`.

## Production data reset — 8 December 2026

On explicit founder authorization ("full reset"), the connected production database
`okdzuqgzgnmmbtjxdaci` was reset to empty: the single auth user, its profile, workspace, community
(`anas`), two courses, post, comment and related rows were deleted. The deletes were dependency-ordered
in one transaction via the Supabase MCP, respecting the `ON DELETE RESTRICT` constraints. All target
tables verify at **0 rows**; `/`, `/explore` and `/search` render a clean empty catalogue with no
degraded banner and `/communities/anas` returns 404. The founder's account was removed, so the app
stays signed-out until a new account is registered. Evidence:
`docs/evidence/mvp/2026-12-08-production-data-reset/summary.md`.

## Hosted migrations applied — 7 December 2026

**The hosted schema matches the release.** `mvp_0027_community_parity` and
`mvp_0028_leaderboard_window` were applied to THE SCENES Supabase project `okdzuqgzgnmmbtjxdaci`.
Each file first ran without error inside a transaction that was rolled back, and migration `0027` had
a corrupt trailing line removed before it was applied. After application:

- the seven new community tables exist with RLS enabled and SELECT-only grants for `anon` and
  `authenticated`;
- the new and changed functions are executable by `authenticated`, not `anon`;
- `community_leaderboard_window(p_community_id, p_window)` exists and is callable, closing the gap
  that would otherwise have broken the week/month leaderboard at runtime;
- existing communities, courses, posts, profiles and categories were not modified.

Supabase advisors still report the pre-existing warnings: `community_public_events` is callable by
`anon` by design, leaked-password protection stays off until the founder enables it in Auth, and four
tables carry multiple permissive SELECT policies. None is a migration failure or a new blocker.

**Verification after the merge.** `bun run typecheck`, `bun run test:unit` (**393 passed, 0 failed**),
`bun run build`, `bun run verify:client-boundary` and ESLint over every changed file pass. The public
landing, Explore and Search pages were loaded in a browser with no console errors; the brand mark,
favicon and connected empty states render as intended.

## Public community creators schema applied — 8 December 2026

**The hosted schema now includes the community-creator byline function.** The additive
`mvp_0030_public_community_creators` migration was applied to THE SCENES (`okdzuqgzgnmmbtjxdaci`). The
hosted migration history records version `20261208084645`.

- `public.get_public_community_creators(uuid[])` returns only public profile fields
  (`handle`, `display_name`, `headline`, `location`, `avatar_url`) for a community's creator;
- it is `security definer` with `search_path = ''`, executable by `anon` and `authenticated` only;
- it returns rows only for `published` communities whose creator profile is `active`, and only when the
  community is `listed` or the caller is a signed-in member of the community or its workspace;
- no table was created or altered and no existing grant was widened;
- the hosted project now records **30** migration-history entries (0001–0030).

**Behaviour checked as `anon`.** One sampled `published` + `listed` community returned exactly one
creator row, and sampled `unlisted` communities returned none, inside a transaction rolled back
immediately. The application calls the function through the caller-bound request client, so the
`anon`/`authenticated` grants cover every real caller.

**Verification after the schema change.** `bun run typecheck`, `bun run test:unit` (**406 passed, 0
failed** across 33 files, 1,088 assertions), `bun run verify:client-boundary` and `bun run build` pass,
and `git diff --check` is clean. See
`docs/evidence/mvp/2026-12-08-mvp-0030-community-creators-hosted/summary.md`.

**One new advisor notice, by design.** The security advisors now also list
`get_public_community_creators` under `anon_security_definer_function_executable`, alongside the existing
`community_public_events` function. Both are intentional: they must read data the caller cannot read
directly, and they return only public fields for content the caller may already view. The remaining
advisories are the pre-existing leaked-password, permissive-policy, unindexed-key and unused-index
notices.

## P4-S6 Web Push schema applied — 7 December 2026

**The hosted schema now includes the optional push layer.** On the founder's explicit instruction, the
additive `phase4_0029_web_push` migration was applied to THE SCENES (`okdzuqgzgnmmbtjxdaci`). The hosted
migration history records version `20261207174552`.

- `private.push_subscriptions`, `private.push_delivery_jobs` and `private.push_delivery_attempts`
  exist with RLS enabled and no grants for `anon`, `authenticated` or `service_role`;
- the four caller-bound RPCs are executable by `authenticated`; the five `push_worker_*` RPCs are
  executable by `service_role` only;
- the `notifications_enqueue_push` trigger is enabled on `public.notifications`;
- a rolled-back transaction with `push_learning = true` created exactly one queued job and left no
  notification, preference, job or subscription row behind;
- the hosted project now records **29** migration-history entries (0001–0029), **31** public base tables
  all with RLS enabled, and **4** private base tables. Those counts were current when the push schema
  landed; the later `mvp_0030` application brought the history to 30 entries (0001–0030).

**Delivery is still off.** No VAPID or encryption key, Cloudflare secret, Worker deployment, real push
subscription, provider request or push message was created. `PUSH_DELIVERY_ENABLED` remains `false` in
`wrangler.push-dispatcher.jsonc`. Live activation still needs separately approved keys, isolated
dispatcher secrets, a real browser subscription, deployment and founder verification.

**Verification after the schema change.** `bun install --frozen-lockfile` (no changes), `bun run
typecheck`, `bun run test:unit` (**404 passed, 0 failed** across 33 files), `bun run build`, `bun run
verify:client-boundary` and ESLint over every changed or untracked source file pass. See
`docs/evidence/phase-4/2026-12-07-p4-s6-hosted/summary.md`.

## Rich post composing and real leaderboard windows - 7 December 2026

**Posts are composed, not typed.** `src/components/domain/rich-text-editor.tsx` is a real editor: it
formats the current text selection (bold, italic, heading, both list styles, quote, inline code, link,
divider), uploads images through the existing post-image function and embeds YouTube/Vimeo/Loom/Wistia
links, with a live preview rendered by the same block renderer the feed uses. Bodies keep storing as
markdown in the existing `community_posts.body` text column, so no migration was needed, and the feed,
post page and creator workspace now render them as blocks instead of raw text. Every toolbar button
acts on the selection; the video button only appears once a supported link is selected.

**Leaderboards have real windows.** `community_leaderboard_window(p_community_id, p_window)` ranks
points whose ledger rows fall inside the last 7 or 30 days, so "this week" and "this month" reflect
stored awards instead of relabelling an all-time total. An unknown window returns
`invalid_window` rather than silently ranking everything. Level reward names and thresholds are read
from the creator's configuration; the ladder no longer promises perks nobody configured.

**Honesty fixes.** The member leaderboard no longer derives rankings from multiplied sample points,
and no fixture data is rendered in place of a connected read.

**Verification.** `tests/unit`: **285 passed, 0 failed** (6 new tests cover the window contract and the
markdown round-trip). `bun run typecheck`, `bun run build`, `bun run verify:client-boundary` and
`eslint` on every changed file pass. The editor was exercised in a real browser: typing, selecting and
applying bold, adding a divider, and switching to preview all behaved. `tests/integration` still needs a
live database and fails identically on a clean tree; that gap is unchanged.

## Creator storefronts and a branding gate before publishing - 7 December 2026

A creator's community is now their own front door, not a generic platform page.

**Discovery carries the brand.** The connected catalogue now selects and returns each community's
cover, icon, logo, About body, keywords and a real active-member count, so explore cards and the public
page show the creator's actual artwork and numbers instead of a blank state.

**The public page is a storefront.** The cover fills a wide band with the name, promise and privacy
badge over it; the icon and logo sit below it with the creator's opening About paragraph, a live member
count, course and upcoming-event counts, and their topic tags. A side card invites the join, and an
existing member is offered sign-in instead. Before joining, a "What members see" panel states plainly
what opens inside - the feed, the classroom and the calendar - with the real course and event counts.
The membership questions render as a real inline form with validation, and the "answer questions to
join free" button is disabled until every answer is filled.

**Branding is required to publish.** `creator_set_community_status` now refuses to publish a community
that has no cover image, no icon, an About body under 40 characters or a placeholder promise, and
returns the missing field names as `branding_required`. The studio disables Publish before the click and
lists exactly what is missing, so the rule is never a server-side surprise.

**Verification.** `bun run typecheck`, `bun run verify:client-boundary`, `bun run build` and `eslint` on
every changed file pass; the unit suite is **279 passed, 0 failed**. The storefront was rendered and
inspected in a real browser at a mobile-width viewport with a temporary local preview record, which was
removed before this commit (verified absent by search). The connected catalogue path and the publish
gate cannot be exercised locally without the migration applied; that remains the founder's post-deploy
check.

## Community parity: categories, screening, links and course release - 7 December 2026

On the founder's instruction to reach Skool feature parity for community management, a single additive
migration `mvp_0027_community_parity` was written for the live project. **It has not been applied**: it
needs the founder's approval before any hosted change.

**What the migration adds (code and schema, ready to apply).** Communities gain cover, icon and logo
images, an About page body, a group colour, discovery keywords, and an optional welcome message with an
on/off switch. New tables store post categories with their own posting permission, post reactions,
actionable-post completion per member, membership screening questions and answers, community links
(public or members-only) and level rewards. Courses gain a cover image and a minimum member level;
lessons gain a drip-release day count. Nineteen new command functions cover every write, each
SECURITY DEFINER with `auth.uid()` derived internally and a required request id; `can_post_in_community`
and `private.can_moderate_community_content` decide who may write.

**What a member now sees.** The connected feed has category chips, search, a composer, reactions, one
click completion on onboarding posts, pinned posts, and a real post thread with replies and moderator
tools. The public community page renders the About copy, links, keywords and the membership questions
before joining, and joining with answers sends them to the moderators. The creator workspace gained
branding and About, post categories, membership questions, links, level rewards, course cover and
access level, and per-lesson drip release.

**Verification on this tree.** `bun run typecheck`, `bun run verify:client-boundary` and `bun run build`
pass; `eslint` is clean on every changed file; the unit suite is **279 passed, 0 failed**, including a
new `tests/unit/community-parity-schemas.test.ts` covering all sixteen new input contracts. Local
development runs in fixtures mode with an empty, honestly empty catalogue, so the new connected
surfaces cannot be exercised in a browser here; that check belongs to the founder after the migration is
applied to the deployed app.

## Real events, real participation and an app lock - 5 December 2026

On the founder's instruction ("make events real, not preview", "implement gamification for real",
"behave fully as native as a mobile/desktop app", and "once a user signs in, lock them inside the
app - no public website"), the connected product now stores real events and real participation, and a
signed-in member no longer sees the public marketing site.

**Real events and RSVPs.** Two additive migrations were applied to the live project
`okdzuqgzgnmmbtjxdaci`: `mvp_0025_gamification` and `mvp_0026_events`. Sessions live in a real
`events` table with a real `event_rsvps` table. A creator manages them from the dashboard (create,
edit, mark completed, cancel, delete); a member reads the community calendar, opens an event and
RSVPs going or interested, with an automatic waitlist once capacity is reached. The public community
page shows the real next upcoming event through a public projection that never exposes the meeting
link; the meeting link is returned only to members who may read the event.

**Real gamification.** `member_points_ledger` is append-only and de-duplicated on
`(user, action, source)`, so replaying an action cannot double-award. Points are granted by database
triggers when a member joins a community (10), completes a lesson (25), creates a post (20), comments
(5) or RSVPs to an event (15); a trigger never fails the underlying write. Levels come from a default
ladder plus optional per-community `community_levels`. The community leaderboard and member directory
now show these real totals instead of placeholder numbers.

**App-like behaviour and the signed-in lock.** The root document uses `viewport-fit=cover` and a
small `native-shell.css` (safe-area padding, no overscroll bounce when installed). Once a verified
member is signed in, the public marketing and account-entry pages (`/`, `/pricing`, `/about`,
`/become-a-teacher`, `/help`, `/legal*`, `/login`, `/register`, `/forgot-password`) redirect into the
app home. Discovery, public community pages, creator profiles, search and password reset stay
reachable, so shared links and recovery still work. This is a navigation guard, not authorization:
every protected route still re-verifies the session on the server.

**Verification on this tree.** `bun run typecheck`, `bun run lint` on changed files and
`bun run verify:client-boundary` pass; `bun run build` succeeds; the unit suite is **366 passed, 0
failed** and the fixture browser suite is **59 passed, 22 skipped, 0 failed**. The live migration was
applied and the live schema inspected (4 new tables, 19 functions, 6 triggers), with regenerated
types committed. Live browser verification of the new surfaces in the deployed app is the founder's
post-deploy check, because local development has no connected catalogue.

Still not connected and still honest about it: transactional email reminders, calendar invites,
native live rooms, payments, the marketplace, the production AI layer and community keywords/spaces
persistence.

## Connected rich lesson content and event tooling - 4 December 2026

On the founder's instruction to implement the Skool/Circle comparison findings and verify them, the
connected classroom now renders structured lesson content instead of flattening it to paragraphs.

- `connectedLessonBlockSchema` accepts paragraphs, headings, callouts (tip/warning/info), ordered and
  unordered lists, fenced code, quotes, dividers and external video blocks. The lesson body is
  version-1 JSONB whose only database constraint is "array of 1–100", so this is a code-only change;
  no migration was applied.
- New `src/lib/rich-text.ts` (markdown to typed blocks and back, inline formatting, safe
  YouTube/Vimeo/Loom/Wistia detection) and `src/components/domain/rich-content.tsx` (rich renderer and
  external video embed). The lesson viewer uses them; the creator lesson editor authors Markdown with
  a caret-aware toolbar and a live preview; connected community posts render through the same
  component with a preview toggle in the composer and edit form.
- Event tooling in the local preview: weekly / every-2-weeks / monthly recurrence, an online meeting
  link (https-validated) or in-person address, a reminder flag, and a browser-generated `.ics`
  "add to calendar" download. There is no events store, so these remain local-preview only and no
  email is sent.

Verification on this tree: `bun run typecheck` (app + scripts), `bun run lint` (changed files),
`bun run build` and `bun run verify:client-boundary` pass. Unit suite **366 passed, 0 failed** across
29 files, including new coverage for the markdown/video parser and the iCalendar builder. The video
contract was checked at runtime (supported provider accepted, unsupported rejected). Live browser
verification of the editor and embeds is the founder's post-deploy check, because local development
has no connected catalogue.

Not implemented and still honest about it: an events store/table, real email reminders, native video
hosting, payments, gamification persistence, and community keywords/spaces persistence (which need
new columns). Nothing here claims those are connected.

## Member image uploads on Cloudflare R2 - 4 December 2026

On explicit founder instruction ("create a bucket and make sure everything upload is possible,
cloudflare r2 not supabase"), platform-managed image storage moves to Cloudflare R2. This supersedes the
earlier "no storage bucket" note for member images; the Supabase Storage buckets created earlier the same
day are unused and pending deletion.

**Implemented locally**

- New R2 bucket `thescenes-media` (Western Europe, WEUR) with a custom domain `media.thescenes.app`,
  created through the founder's own Cloudflare dashboard. Public reads are served from that origin; the
  Worker never proxies image bytes.
- Uploads use the Worker's R2 binding (`MEDIA`), configured in the committed `wrangler.jsonc`, so no
  storage credential is stored in the application environment. `bunx wrangler deploy --dry-run` confirms
  `env.MEDIA (thescenes-media) R2 Bucket` and `env.R2_PUBLIC_BASE_URL` are bound.
- Server adapter (`src/server/storage/r2.server.ts`) and media service (`media.service.server.ts`):
  PNG/JPEG/WebP only, decoded size capped at 5 MB, objects stored under the caller's own folder, and a
  new `media-upload` rate-limit policy (20 / 5 min, fail-closed).
- Profile avatar and cover uploads in Account Settings, and a post-image composer with preview and
  author-only remove in the creator workspace. `CreatorPost` now carries the author avatar and post
  image, rendered from the media origin.
- Security: image URLs are only accepted when they live under this deployment's media origin
  (`isOwnMediaUrl`); the post-image upload checks `can_post_in_community` before any byte is stored;
  profile writes stay pinned to the caller's own active row through the existing `profiles_update_own`
  policy and additive column grants.
- Migration `20261204120000_mvp_0024_media_uploads.sql` (**applied to THE SCENES 4 December 2026**):
  adds `profiles.avatar_url`/`profiles.cover_url`, `community_posts.image_url`, the author-only
  `set_community_post_image` command, and a read-only `can_post_in_community` wrapper. Additive only;
  post-apply check confirmed 2 profile columns, 1 post column and both functions.

**Verification on this tree**

- `bun run typecheck` (app + scripts), `bun run lint` (touched files), `bun run build`: pass.
- Unit suite: **336 passed, 0 failed** across 27 files (new cases for the upload contracts and the
  `media-upload` policy). `bun run verify:client-boundary`: verified.
- `wrangler deploy --dry-run`: binding present.
- Deployed Worker `thescenesapp` (after the 4 December push) reports bindings `MEDIA` → R2 bucket
  `thescenes-media` and `R2_PUBLIC_BASE_URL`. `thescenes.app` responds 200; `media.thescenes.app`
  resolves over valid TLS and returns 404 at the bucket root (expected: no object at `/`).
- Not yet run: the live upload round-trip. That is the founder's browser check after deployment. Local
  development has no Worker binding, so uploads fail closed with `UNAVAILABLE` instead of faking success.
- The two unused Supabase Storage buckets (`media` public, `attachments` private) were deleted through
  the dashboard; both were empty and a post-delete check returns no such buckets. Storage now lives in R2.

**Remaining for this slice**

1. Founder verifies the upload round-trip in the browser (avatar, cover, post image) and that the saved
   object loads from `media.thescenes.app`.
2. Community and course _cover_ pickers in the creator workspace remain preview-only (they predate this
   slice and have no persisted column); they are not claimed to upload.

## Community posts and comments - 4 December 2026

This pass addresses the "Community must work" part of the workspace mandate. The connected creator
workspace could manage a community's settings, but a community could not carry a conversation because
no posts or comments table existed. This adds that vertical slice. The migration is applied to THE
SCENES and the code is deployed after founder approval on 4 December 2026.

**Implemented locally**

- Two new tables: `community_posts` and `community_post_comments`, with length checks, indexes and
  `ON DELETE CASCADE` from a comment to its post.
- Row-level security: a post is readable when the caller manages the workspace, belongs to the
  community, or the community is published/listed/public. Comment visibility follows its post. There
  is no client insert/update/delete grant; writes exist only as caller-bound functions.
- Six SECURITY DEFINER commands with an empty `search_path`: create/update/delete post and
  create/update/delete comment. `auth.uid()` is derived inside each function, a null `request_id` is
  rejected, only the author may edit, and a workspace manager may delete for moderation.
- Connected creator workspace: the Community tab now shows a real post composer and feed below the
  community settings, with author names, timestamps, inline editing of your own posts and comments,
  comment threads, and deletion. No fabricated rows and no simulated success.
- Contracts, repository reads (RLS-scoped), service layer, server functions and a 12-case unit test.

**Applied to THE SCENES**

1. Migration `20261204100000_mvp_0023_community_posts.sql` was applied on 4 December 2026. It is
   additive: two new tables, two policies, six functions, and it changes no existing table, policy or
   grant. Verified in the hosted database: both tables exist and have RLS enabled, both policies
   exist, all six functions are SECURITY DEFINER and executable only by `authenticated` (not `anon`),
   and the tables grant SELECT to `authenticated` with zero INSERT/UPDATE/DELETE grants.

**Verification on this tree**

- `bun run typecheck`, `bun run lint`, `bun run build`: pass.
- Unit suite: **326 passed, 0 failed** across 27 files (was 314/26).
- Not run: hosted browser flows that need a signed-in manager. The founder tests posting in the live
  creator workspace.

**Still not implemented**

Community posts/comments now exist in code; tags, events, file uploads and the public member-facing
feed still have no production tables or storage bucket. They remain unimplemented and no placeholder
control is shown for them.

## Authenticated workspace completion - 4 December 2026

This pass addressed the founder's workspace objective: real creator/member functionality with no
fake controls, no simulated success and no "Coming soon" placeholders in the connected experience.
It is committed as `b42da17`, pushed to `main`, and deployed to production on 4 December 2026 after
founder approval.

**Implemented and verified locally**

- Creator Categories: the connected workspace now lists the real shared taxonomy and saves the
  community's primary category through the existing `creator_update_community` command. No new table
  and no client-side fabrication.
- Creator Members: the connected workspace lists real community memberships through
  `creator_list_community_members`, a new caller-bound, manager-scoped read (owner/admin/editor). It
  returns a display-only projection (name, handle, headline, role, status, join date) and never email
  or auth data. Roles are read-only; no invite or role-change control pretends to work.
- Creator Overview: the Members stat reads the same real directory and shows an em dash instead of a
  false zero while the directory is unavailable.
- Account settings: real email change with confirmation, current-password re-verified password change
  with other-session revocation, sign out everywhere, own-data JSON export limited by RLS, and a real
  session summary. No credential is stored or logged by the app. Fixture mode states plainly that it
  changes nothing.
- Routing: protected routes are guarded in their loaders; an unauthenticated visitor is sent to
  `/login` with an allowlisted `next` path, and connected `/c/*` member surfaces redirect to the real
  public community page rather than showing fixture content.
- Honesty: connected Events and Referrals render explicit empty states with no fake rows or buttons.
  Public status and marketing copy that previously said "Coming soon" now says "Not available yet",
  which makes no timing promise. Fixture-mode previews keep their deterministic sample data.

**Applied to THE SCENES**

1. Migration `20261204090000_mvp_0022_creator_member_directory.sql` was applied on 4 December 2026.
   It creates one SECURITY DEFINER function with an empty `search_path`, revokes execute from
   `public` and grants execute only to `authenticated`; it changes no table, policy or existing
   grant. Verified in the hosted database: the function exists, is SECURITY DEFINER, and only
   `authenticated` can execute it.

**Still not implemented**

1. Community posts/comments, tags, events and file uploads still have no production tables or storage
   bucket. They remain unimplemented and no placeholder control is shown for them.

**Verification on this tree**

- `bun run typecheck`, `bun run lint`, `bun run build`: pass.
- Unit suite: **314 passed, 0 failed** across 26 files.
- Fixture browser suite: desktop **21 passed, 6 expected skips**; mobile **19 passed, 8 expected
  skips**; 0 failed. The canonical-route and discovered-internal-link checks pass, so no nav or footer
  link returns a missing page.
- Not run: connected/hosted browser flows that require a signed-in manager, because no account
  credentials were used here. The founder tests those in the live app.

**Live verification after deploy**

- `/marketplace` and `/help` now serve the new not-available copy; the previous "Coming soon"
  wording is gone from those responses.
- 63 same-origin links discovered on `/`, `/explore`, `/help`, `/about`, `/pricing`,
  `/become-a-teacher` and `/marketplace` were requested; every page link returned HTTP 200 and no
  page rendered the not-found screen.
- `/categories/ai-automation` correctly returns 404 because the hosted taxonomy uses `ai`, `design`,
  `web-product`, `business-freelancing` and `content`; the old slug only exists in fixture data.

## Public launch â€” 4 December 2026

The founder authorized immediate public launch. Completed:

- Hosted migrations `mvp_0020_creator_publishing` and `mvp_0021_onboarding` applied to THE SCENES.
- The fixed-UUID demo catalogue graph and its `@catalogue.invalid` auth users were deleted from the
  hosted database. One real test account, the five launch taxonomy categories, and zero communities,
  courses, workspaces, modules or lessons remain.
- The Worker runs `APP_RUNTIME=production`, `VITE_DATA_MODE=supabase-production`,
  `RATE_LIMIT_DRIVER=upstash`. Supabase, Resend and Upstash secrets are present server-side.
- Feedback delivery is disabled (`FEEDBACK_PROVIDER=memory`) until the private Notion feedback
  database and its integration token are provisioned; it is reported as disabled, not as working.
- The fixture catalogue still exists for deterministic local tests but contains no invented creators,
  communities, courses, posts, events or products; connected routes read Supabase only.

Live verification after the final production build: `/`, `/explore`, `/login`, `/register`,
`/pricing`, `/about`, `/help`, `/become-a-teacher`, `/search` and `/categories/ai` return HTTP 200 with no
fixture, demo, legacy-branding or "preview build / live accounts coming soon" text. Public auth pages now
state that the platform is live. The hosted catalogue contains 0 communities, 0 courses, 0 lessons and 5
categories. The remote repository keeps only `main`; all 35 stale branches were deleted and the 16 legacy
pull requests were closed. Local stale branches and worktrees were also removed. Connected onboarding no
longer reads or writes `localStorage`; the server command is authoritative and only a same-session
in-memory mirror remains. The PWA install dismissal is also in-memory, so production product state never
depends on browser storage.
**Accepted risk:** Wave 5 representative-load, burst/recovery and restore rehearsal has not run. The
public launch therefore makes no scale or issue-free promise. Feedback delivery and real-account
email delivery still require founder-side provider verification after launch.

## Production-readiness hardening - 4 December 2026

A full audit-and-remediation pass on the live product. Pushed to `main` and deployed to production on
4 December 2026 after founder approval (Cloudflare deployment at 12:01 UTC).

**Security**

- Added a global response middleware (`src/middleware/security-headers.ts`, wired in `src/start.ts`)
  that sets Content-Security-Policy (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
  no `unsafe-eval`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, COOP/CORP, and HSTS on HTTPS only. These headers were previously absent on
  document responses.
- Added identity-scoped `account-write` rate limiting to profile updates, leaving a community and
  notification mutations, and an `password-recovery` limit to the recovery code exchange.
- The public password-reset page no longer renders the operator "check account-email setup"
  diagnostics panel in production.
- The route error screen no longer prints the raw error message; failures show a neutral message.

**Honesty and real data**

- Rebuilt `/creators/$handle` from the published catalogue (previously it redirected to Help in
  production) with no fabricated followers, ratings or follow action.
- Homepage falls back to all published communities when no item is flagged `featured`; category counts
  and the "founded" date now come from real records instead of hardcoded zeros or a fabricated
  `2026-01-06`.
- Community, classroom, members and shell surfaces hide "0 learners / 0 stars" noise, show
  "New course" and "Be one of the first members" instead, and present an honest empty state when a
  community has no published course.
- Removed false capability claims from About and marked Events as "Coming soon" on Become a Teacher.
- Removed the landing-page screenshot gallery: the images showed a fictional community, invented
  member counts and people who do not exist. The four JPEGs were deleted from `public/media/screens/`
  and replaced with an honest capabilities section and a real creator checklist (`docs/ASSET-PROVENANCE.md`).
- Referral tools, creator events, members, categories and other unconnected deep routes already gate to
  a production "Coming soon" state; verified and left in place.

**Verification on this tree**

- `bun run typecheck`, `bun run lint`, `bun run build`: pass.
- unit suite: **305 passed, 0 failed** across 25 files (adds discovery/honesty and security-header
  coverage).
- fixture browser suite (desktop, tablet, mobile): **59 passed, 22 expected skips, 0 failed**. No CSP or
  hydration regression.

**Still open**

- Notification RLS does not yet enforce `is_active_profile()` (F8); fixing it needs a reviewed migration
  plus a hosted local-database gate, which is unavailable without Docker.
- Supabase Auth SMTP and the redirect allowlist for `https://thescenes.app/auth/confirm` and
  `https://thescenes.app/reset-password` need founder/dashboard confirmation; the app cannot verify
  them.
- Feedback still runs `FEEDBACK_PROVIDER=memory` until `NOTION_API_KEY` and `NOTION_DATABASE_ID` exist
  and the database is shared with the Notion integration.
- Wave 5 capacity/recovery evidence remains deferred under ADR-041.

## MVP creator publishing and persisted onboarding â€” 2 December 2026

Branch `mvp/real-product-onboarding-and-publishing`. This work makes the creator workspace and first-run
onboarding real in connected modes while keeping fixtures in local/dev/tests. No push, merge or deploy
was performed, and no hosted database was mutated.

Status by category:

- **IMPLEMENTED AND TESTED (code/local):** creator server functions and a server-only service/repository
  that are caller-bound (verified principal required, per-identity rate limit consumed, verified
  snapshot re-read through RLS after every write); the connected CreatorStudio UI (create workspace,
  edit/publish/unpublish/archive community, draft modules/lessons/outcomes/resources, draft/publish
  courses); persisted onboarding through `save_my_onboarding`; schema-level validation for every
  payload; a bounded non-leaking error envelope; and a loader auth guard on the three creator routes.
  Verification on this tree: `tsc --noEmit` (app and scripts), `eslint .`, `bun test scripts tests/unit`
  (299 passed, 0 failed) and the production `vite build` all pass.
- **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED:** the two additive migrations
  (`20261120120000_mvp_0020_creator_publishing.sql`, `20261120120500_mvp_0021_onboarding.sql`) and the
  rolled-back pgTAP suite `supabase/tests/0006_creator_onboarding_test.sql`. They are authored and
  reviewed, but not applied or executed here because no local database runtime (Docker) is available
  and hosted mutation of THE SCENES is not authorized. Live RLS/grant/command behaviour therefore
  remains owed.
- **REQUIRES FOUNDER CONFIGURATION:** nothing new is required to run the creator workspace locally; the
  existing P4-S1/S2/S4 provider items (Resend, Upstash hosted secrets, GitHub feedback repo) are
  unchanged and still pending.
- **COMING SOON (unchanged placeholders):** creator Analytics, Earnings and Live sessions are shown as
  coming-soon badges in the studio; no fake controls back them.
- **BLOCKED:** applying the migrations and running the pgTAP suite against a real database, and any
  deployment, remain blocked pending founder authorization and a database runtime.

Scope boundaries preserved: production still starts empty of fictional users/communities/courses; no
pricing surface was added; unimplemented dashboard sections present honest coming-soon states; and the
creator shell shows its Preview badge only in fixtures mode.

### Release-readiness corrections â€” 4 December 2026

On the same branch, the CI failure (`bun run audit` exiting 1 on dependency advisories) was fixed with
`overrides` (cross-spawn, ws, minimatch); `bun audit` now reports no vulnerabilities across 506
packages. Stale fixture assertions in `e2e/critical-flows.spec.ts` were corrected to the intended
pricing-redirect, marketplace coming-soon and empty-search behaviour. The fixture Playwright suite now
forces the process-local rate limiter and in-memory feedback inbox (a developer's Upstash/GitHub
`.env` can no longer make the suite non-deterministic) and warms the dev server before the parallel
run; the full suite passes (`44 passed, 22 skipped, 0 failed`).

Confirmed creator/onboarding defects were fixed in code and migrations: a malformed lesson body is
rejected instead of raising or being silently ignored; clearing a lesson body now deletes the stored
content; a null community category now clears the selection; deleting a lesson or module a learner has
completed returns a bounded `in_use` error instead of a raw FK violation; workspace creation retries
slug races; onboarding focus areas reject null/blank elements; and the connected onboarding save only
mirrors completion into the browser store after the server save succeeds. New pgTAP coverage is in
`supabase/tests/0007_creator_corrections_test.sql` (authored; not executed here because no local
database runtime exists).

Verification on this tree: `eslint .`, `tsc --noEmit` (app and scripts), `bun audit` (0
vulnerabilities), `bun test scripts tests/unit` (299 passed), `vite build`, and the full fixture
Playwright suite all pass. `db/database.types.ts` was normalised to LF. Applying the migrations and
running the pgTAP suite, plus any push/merge/deploy, remain blocked on founder authorization and a
database runtime.

## Feedback switched to GitHub Issues â€” 26 November 2026 (ADR-049)

> **Superseded 8 December 2026 by ADR-054.** Feedback now files a page in a private Notion database;
> the GitHub adapter and the `GITHUB_FEEDBACK_*` variables are removed. See the 8 December entry above.

The WhatsApp direct-chat feedback backend (ADR-048) is replaced by a GitHub Issue created server-side
through the official GitHub REST API. `FEEDBACK_PROVIDER=github` plus `GITHUB_FEEDBACK_REPO` and
`GITHUB_FEEDBACK_TOKEN` selects it; those values are server-only and never committed. Each submission
becomes an Issue with category labels and a title prefix such as `[BUG] Course enrollment problem`.
The private repository is the founder's management interface â€” no feedback database, no Supabase
feedback table, no owner dashboard. Setup: `docs/GITHUB-FEEDBACK-SETUP.md`. The old
`docs/WHATSAPP-FEEDBACK-SETUP.md` was removed. No real token, hosted variable or deployment is
claimed.

## P4-S2 rate limiter connected to Upstash â€” 19 November 2026 (local development only)

At the founder's explicit request, the official Upstash CLI (`npx -y upstash setup --opencode`) installed
the **Upstash MCP server** (`https://mcp.upstash.com/mcp`, OAuth on first use) and the **Upstash skills**
into `~/.config/opencode`. The same CLI minted a temporary database, which was then **claimed into the
founder's Personal team** and is now a permanent **Free-tier** database:

- Name `the-scenes-rate-limit`, **Region Cape Town, South Africa (`af-south-1`)**, Free plan, $0/month.
- `RATE_LIMIT_DRIVER=upstash`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and a generated
  64-hex `RATE_LIMIT_HASH_SECRET` live in the git-ignored `.env`; all four are server-only and absent
  from the client bundle. It stores only `rl:*` keys.
- Evidence: `bun run verify:rate-limit:prove` â†’ **26/26 checks passed**, including two separate OS
  processes sharing one bucket (20 allowed / 4 blocked of 24 concurrent `login` attempts), a cold-start
  process inheriting the limit, a `memory` control admitting 24/24, provider-side counter `24` with a
  ~15-minute TTL, fail-closed auth vs fail-open learning writes, a real-endpoint 401 rejection, and a
  clean client bundle. Output: `.audit/p4-s2-upstash/prove-af-south-1.txt` and timestamped JSON.
- Latency from this development machine to `af-south-1`: limiter `p50 77.7 ms` / `p95 85.6 ms`, equal to
  a bare `PING` within noise. (An earlier unclaimed instance in the default region measured 239 ms,
  which is what motivated the Cape Town region choice.) Still not a production latency claim â€” measure
  again with the Worker deployed near the database.
- Command cost reduced (19 November 2026): an allowed check now costs 2 billed commands instead of 3
  (`PTTL` is only requested when a request is rejected), and repeats of a provider-confirmed block are
  answered locally at 0 commands. Before/after table: `docs/RATE-LIMITING.md#resource-cost`.
- Still **not** authorized or done: setting hosted staging or production secrets, any deployment, or any
  load/scale claim (ADR-041).

## Founder working mode update â€” 13 November 2026 (ADR-046)

The founder set the standing working mode: local-first work with no Docker dependency, code synced to
GitHub when needed; hosted/provider actions run only when the founder connects the required tools and
approves the target; the founder creates provider accounts (Resend, Upstash, others) himself, with the
environment contract kept ready so pasted credentials work; feedback uses a direct WhatsApp chat to
the founder (`wa.me`, ADR-048) instead of the blocked Telegram bot; after a GitHub push and Cloudflare
deployment the founder tests himself; and agents summarize reviews, plans and blockers in chat in plain
English.
The historical root audits (`*_AUDIT.md`, `ARCHITECTURAL_RISKS.md`, `RECOMMENDED_CHANGES.md`,
`FINAL_ARCHITECTURE_ASSESSMENT.md`) describe the pre-implementation Phase 0 state and are superseded
by this page.

## Frontend audit Batch 1 â€” 14 November 2026

A frontend/competitor audit (`docs/FRONTEND-COMPETITOR-AUDIT-2026-11-14.docx`) reviewed the
implemented surfaces against the reference Skool/Circle material and the creator-setup guidance.
Batch 1 implemented only compute-safe, in-phase public-surface and accessibility work; no
backend, payment, admin, AI or provider wiring was added.

- New public `/become-a-teacher` teacher-recruitment page (surfaces, steps, honest "what is not
  connected" status, FAQ). Linked from primary nav, footer and category pages.
- New public `/categories/$slug` category landing page from the data-driven seed categories.
  Linked from the landing category grid, Explore's selected-category hint, the public community
  page's category badge, and cross-linked between categories.
- Landing category links now resolve to category pages instead of pre-filtered Explore URLs.
- Accessibility: account/avatar menu accessible names now include initials on the public, member
  and community shells; the category page gained an `h2` section heading to keep heading order
  sequential.
- Docs corrected: `docs/FRONTEND-RESEARCH-EVIDENCE.md` creator routes now use the real
  `/dashboard/*` paths instead of the assumed `/workspace/*`.

Verification at this batch: `typecheck` and `eslint` pass; production build passes; Playwright
fixture suite is **32 passed, 16 skipped, 0 failed** across desktop/tablet/mobile, including the
two new canonical routes and the internal-link graph; Lighthouse on `/c/ai-builders-guild`,
`/become-a-teacher` and `/categories/ai-automation` is accessibility/best-practices/SEO **1.0**
with no failures; zero console errors on the changed pages.

Still intentionally out of scope (needs founder decisions or a later approved phase): real
payments/checkout for creators, admin workspace, marketplace transactions, production auth and
secrets, AI layer, web push, R2, and any one-to-one competitor copy or protected content.

## Frontend audit Batch 2 â€” 14 November 2026

Batch 2 extended fixture-only onboarding, engagement and creator surfaces. Nothing here connects a
provider or a payment; every "connected" claim is withheld and each surface says plainly what is a
local preview.

- Onboarding: a guided first-run flow and community screening questions (up to three) on the public
  community page before joining.
- Member home "Start here" checklist on the community feed, with dismiss and progress controls.
- Events: email-reminder toggle on the event page (copy states no email is sent), RSVP retained.
- Gamification view: levels, points and leaderboard remaining fixture-driven.
- Creator analytics and referral dashboard: fixture metrics with explicit "not financial data" labels.
- Pricing clarity page copy aligned to the approved external-link launch direction (ADR-029).

Verification at this batch: typecheck, eslint, production build and Playwright all passed; the
interaction review confirmed the checklist counter, event-reminder toggle and welcome notification
work. Prior intermittent failures were React hydration timing and cross-tab fixture-state artifacts,
not code faults.

## Frontend audit Batch 3 â€” 14 November 2026

Batch 3 closed the remaining competitor-parity gaps that can be implemented safely in the fixture
frontend: no-emoji cleanup, creator branding/media uploads, creator-managed categories, drip content,
Course Key import, deeper affiliate controls, spaces/layouts, discovery keywords, a custom-domain
placeholder, a posting-level gate, a creator setup checklist and a member location summary. Uploads
are preview-only (`URL.createObjectURL`) and every control states that storage is not connected.

- No-emoji policy: removed the last decorative glyphs (`âœ“`, `âœ•`, `â—`, `â†’`, `âŒ˜`) from `src`, replacing
  them with real Lucide icons or styled dots. No emoji remain in the product source.
- Branding/media: a shared `MediaCover`/`MediaUploadField` primitive renders real images with generated
  fallback art. Community icon (128Ã—128), wordmark logo (200Ã—50), cover (1084Ã—576) and course cover
  (1460Ã—752) uploads exist in the creator workspace; license-safe generated SVG placeholders live in
  `public/media/`.
- Creator categories: `/dashboard/categories` lets a creator create and remove draft categories, which
  become selectable in the community editor. Public listing still requires review.
- Drip content: lessons support a per-lesson unlock delay measured from the member's join date; locked
  lessons show an unlock explanation and cannot be completed.
- Course Key import: a creator can enter an `ABCD-1234-EFGH` key to duplicate fixture content locally.
- Affiliate depth: 10%â€“50% commission control, affiliate performance table, invitation links with access
  level, trial length and coupon, and a "payouts not connected" placeholder.
- Spaces/layouts and discovery: community settings gained Branding, Spaces and Discovery tabs (space
  groups, space types, Feed/List/Card layouts, space icon uploads, external links, up to 11 SEO
  keywords, custom-domain placeholder, minimum posting level).
- Creator setup checklist on `/dashboard/creator`; 72-hour email-broadcast cooldown copy; member location
  summary on the community members page.

Verification at this batch: `tsc --noEmit` (app and scripts), `eslint`, and the production build pass;
Playwright route/visual contracts pass; the full fixture suite is unchanged at **32 passed, 16 skipped,
0 failed**. `docs/COMPETITIVE-PARITY-MATRIX.md` maps every report item to implemented, placeholder or
blocked.

## Simple progress view

These are milestone estimates, not percentages generated from lines of code:

- clickable fixture application: **100%**;
- Phase 3A learning vertical slice (Waves 1â€“4): **complete and verified**;
- Phase 3A capacity/recovery rehearsal (Wave 5): **deferred by founder decision (ADR-041)**;
- complete Phase 0â€“10 product vision: **about 30%**;
- live in production since 4 December 2026; browser verification passes, but full production hardening
  still has open items recorded above;
- ready for unrestricted scale: **no** (Wave 5 capacity/recovery is deferred).

## What is complete

- Phase 0 governance and architecture foundation;
- Phase 1 design direction;
- Phase 2 fixture-backed frontend with all 32 primary page types;
- responsive fixture verification on desktop, tablet and mobile;
- Phase 3A Wave 0 clean-install, environment and loopback-isolation setup;
- Phase 3A Wave 1 implementation files: 18 migrations, deterministic seed, database security tests,
  command tests and local database gate tooling;
- Phase 3A Wave 1 live local gate: migrations, deterministic resets, 239 database tests, schema lint,
  generated-type drift and seven real API integration tests;
- loopback isolation preserved across database resets and pgTAP helper containers;
- Wave 2 server/security implementation: request-lazy configuration, request-scoped Supabase client,
  hardened cookies/cache headers, verified-claims helper, request IDs, CSRF, safe errors/log redaction,
  local rate limiting, initial repository/service boundary and client-bundle protection;
- focused local Auth integration: 4 tests and 37 assertions covering profile bootstrap, verified claims,
  hostile metadata, duplicate handles, provider-safe login failures, partial profile updates and
  cross-account denial;
- initial connected registration, login, root viewer, onboarding, settings and awaited-logout UI;
- explicit `supabase-staging` environment validation using only an HTTPS project root and a modern
  `sb_publishable_...` key, with cookie security derived from the application request protocol;
- exactly 18 accepted migrations applied to the empty THE SCENES pre-production project with no seed,
  role file, reset or history repair;
- hosted schema/RLS/grant/function/trigger verification and post-migration advisors;
- hosted Auth URL configuration with Confirm Email preserved;
- a confirm-then-password-login handoff that strips provider details and blocks onboarding/settings
  until a verified session exists;
- founder-reported real-inbox verification: pre-confirmation login blocked, confirmation returned to
  login, post-confirmation login succeeded, and onboarding opened;
- Wave 3 closure: 27 negative auth tests covering open-redirect prevention, origin validation,
  confirmation parameter stripping, and approved-path enforcement;
- Wave 4 server foundation: `CommunityRepository`, `LearningRepository`,
  `community.service.server.ts`, `learning.service.server.ts`, `learning.functions.ts` with
  `joinCommunity`, `leaveCommunity`, `enrolInCourse`, `completeLesson`, and `getLearningState`;
  `getSessionProfile` now returns real joined-community membership data;
- Wave 4 connected catalogue/repository, real Explore/community/classroom/lesson/My Learning data,
  protected-content locks, onboarding community selection, real progress hydration, and external HTTPS
  resources;
- hosted deterministic fictional catalogue loaded after founder authorization and exact dry run;
- Wave 4 RLS/access/idempotency/leave-rejoin matrix passed in rolled-back hosted transactions;
- hosted public browser acceptance: 12 checks passed across desktop, tablet, and mobile;
- fresh fixture regression: 26 passed, 16 expected skips (12 hosted-only connected checks plus 4
  duplicate viewport route checks), 0 failed;
- Wave 5 query plans: all 5 core Wave 4 application queries use index scans with no sequential
  scan observed on the hosted pre-production database.
- Phase 4 code/local: runtime configuration resolved from the merged Cloudflare `__env__` bindings plus
  `process.env` (ADR-045); build-time data-mode module removed; a misconfigured connected deployment
  fails closed with a variable-name-only notice. P4-S2 distributed rate limiting, P4-S3 connected
  in-app notifications, P4-S4 GitHub Issues/memory feedback provider and P4-S5 PWA/installability are
  implemented with tests. Settings â†’ Account shows a read-only integration health report (names and
  states only). P4-S6 Web Push is implemented code/local (ADR-050) with its additive schema applied
  (ADR-051); fixture mode reports it `disabled` and live delivery remains gated on separately approved
  runtime configuration. P4-S7 R2 and application (Resend) email remain `disabled`.

## What is not complete

The Phase 3A learning vertical slice (Waves 1â€“4) is complete and independently verified. By founder
decision in ADR-041, the Wave 5 capacity/recovery rehearsal is **formally deferred**: the deterministic
representative dataset, 25-operation/second sustained workload, burst and 30-second recovery
measurement, `EXPLAIN (ANALYZE, BUFFERS)` manifest, allowlisted data-only restore rehearsal, and
portability export are not executed. This is a recorded residual risk, not a claim that every Phase 3
exit criterion is met. The rehearsal remains a mandatory precondition before any staging load test,
public launch, or scale claim. The local database stack is stopped; the Docker engine was unavailable
and the unrelated `call-hola` local Supabase project owns the usual ports, which this project did not
stop or modify. The founder-controlled account did not establish an active session in the shared test
browser, so the authenticated browser replay of join â†’ enrol â†’ protected lesson â†’ complete â†’ reload was
not captured on this tree; those same transitions were verified at the hosted database/RLS boundary.

Profile updates now preserve omitted optional fields, clear only explicit `null`, and route persistence
through the profile repository. The local limiter now removes expired buckets and enforces a fixed
maximum bucket count without adding a provider or dependency.
The focused local Auth suite now passes in the supported WSL2 environment: registration/profile
bootstrap, verified claims, hostile metadata, duplicate-handle atomicity, safe login failure, partial
profile updates and profile isolation all execute with user-scoped clients. The earlier JWT-expired
failure was an approximately eight-hour Windows/WSL clock mismatch; running GoTrue and the Auth test
process together inside WSL resolved it without weakening expiry or claim verification. A dedicated
`test:integration:auth` command prevents the unrelated database concurrency suite from being selected.
The founder designated **THE SCENES** (`okdzuqgzgnmmbtjxdaci`) as the application's final long-term
Supabase project. It is intentionally treated as **PRE-PRODUCTION** until the release gate passes; no
separate staging project will be created. Email confirmation is enabled and must remain enabled. The
remote project now has 30 accepted migration-history entries (0001–0030), 31 public base tables and 4
private base tables. Every expected table has RLS enabled. The founder-authorized deterministic
fictional catalogue is loaded; it contains no seeded learner, customer, payment, membership, enrolment,
or completion. No production deployment is claimed.

Phase 4 code/local gaps that remain explicit:

- the P4-S3 notifications migration (`20261111120000_phase4_0019_notifications.sql`) is applied to
  `okdzuqgzgnmmbtjxdaci`; its connected tables remain empty and owner-scoped;
- the P4-S4 GitHub feedback repository, the P4-S2 Upstash database and the P4-S1 Resend domain/key are **not
  created**; the code is configuration-ready and fails safe without them;
- P4-S5 is code/local only; no deployment has been made and the service worker is registered only in a
  production build;
- P4-S6 Web Push is implemented code/local (ADR-050) and its additive schema is applied to the hosted
  project (ADR-051). No real VAPID/encryption keys, real subscription or deployed dispatcher exist, so
  live delivery remains separately gated. P4-S7 (R2 objects) remains **not approved and not
  implemented**.

See `docs/CLOUDFLARE-DEPLOYMENT.md` for the variables and verification steps an approved deployment uses.

## Phase 4 code/local verified checks â€” 11 November 2026

- complete unit suite: **264 passed, 0 failed** across 23 files (adds runtime-environment, P4-S4
  feedback/integration-health and P4-S5 PWA conformance coverage);
- `bun run typecheck`, `bun run lint`, `bun run verify:client-boundary` and `bun run build`: passed;
- production build copies `manifest.webmanifest`, `sw.js`, `offline.html` and owned icons into
  `.output/public`, and the built Worker reads `globalThis.__env__`;
- `bun run test:fixture`: fixture browser suite passed with expected skips and 0 failures (see the
  evidence manifest for the exact counts of the run);
- manual browser check: `VITE_DATA_MODE=supabase-staging` with no URL/key rendered the configuration
  notice (HTTP 200) with no fixture identity and no mode leak.

These are code/local checks. They do not prove a hosted deployment, a real WhatsApp handoff, a real
push subscription, an Upstash connection, or Wave 5 capacity/recovery.

## Phase 3A verified checks â€” 11 November 2026

- focused environment/server-boundary tests: **40 passed, 0 failed**;
- complete unit suite: **177 passed, 0 failed**;
- TypeScript check: passed;
- ESLint: passed;
- production application build: passed;
- client/server boundary scan: passed;
- dependency audit: no reported vulnerabilities across 505 packages after the repository's one explicit
  advisory exception;
- `git diff --check`: passed;
- hosted-mode browser checks: unauthenticated onboarding/settings redirect safely, no fixture identity
  appears, confirmation parameters are stripped, unsafe return paths are normalized, and no console or
  meaningful network failure was observed;
- founder-reported manual hosted journey: check-email state, pre-confirmation denial, confirmation
  return, post-confirmation login and onboarding all passed;
- Wave 5 query plans: 5 core queries confirmed to use index scans, no sequential scan, on hosted
  pre-production database via MCP `EXPLAIN (FORMAT JSON)`;
- fresh fixture browser regression (11 November review tree): **26 passed, 16 expected skips, 0
  failed**; 12 skips are the hosted-only connected suite and 4 are duplicate viewport route checks;
- hosted public connected browser suite: **12 passed, 0 failed** across all three viewports;
- rolled-back hosted access matrix: join/enrol/complete, cross-user isolation, private concealment,
  idempotency, leave lock, history preservation, and rejoin restoration passed.

These checks verify Waves 1â€“4 on the current tree. They do not replace Wave 5's capacity, recovery,
restore, portability, and final acceptance gates.

## Wave 1 live acceptance â€” 6 November 2026

- `bun run phase3:stack:start`: **passed**, `isolated: true`;
- `bun run db:reset`: **passed**, all 18 migrations and seed applied;
- `bun run db:test`: **239 passed, 0 failed**;
- `bun run test:db`: **passed**; both reset fingerprints matched
  `3dfef29769540bdd5896bcb5ba8ec659`, database lint passed and generated types matched;
- `bun run test:integration`: **7 passed, 0 failed**, 117 assertions;
- `bun run test:unit`: **127 passed, 0 failed**;
- `bun run typecheck`, `bun run lint`, `bun run build`, `git diff --check`: **passed**;
- `bun run phase3:stack:stop`: **passed**; no project containers remain.

Redacted evidence is in `docs/evidence/phase-3/2026-11-06-phase3a-wave1-live/`.

## Wave 2 acceptance â€” 6 November 2026

- focused server/boundary tests: **15 passed, 0 failed**;
- local/server integration: **20 passed, 0 failed**, including a loopback-only local Auth smoke;
- complete unit suite: **139 passed, 0 failed**;
- `bun run typecheck`, `bun run lint`, `bun run build`, `bun run verify:client-boundary`, and
  `git diff --check`: **passed**;
- first fixture run: **25 passed, 1 failed, 4 intentional skips**; a Playwright screenshot caret
  mutation caused a hydration warning, and `caret: "initial"` fixed the targeted desktop test;
- second fixture run: **23 passed, 3 failed, 4 intentional skips** after Vite temporarily failed to
  serve its own dynamic client entry; the three affected checks then passed on fresh servers
  (**3 desktop route/visual + 1 tablet creator-flow test**);
- review: no Critical or High finding remains; no provider implementation or privileged marker appears
  in the client bundle; fixture mode refuses provider creation before network access;
- final fixture promotion run: **26 passed, 4 intentional skips, 0 failed**;
- escaped unexpected errors now log only request ID and safe error class/name before returning the
  generic no-store 500 envelope; missing/cross-site/mismatched-origin CSRF cases are executable denials.

**Wave 2 is promoted.**

## Official working mode â€” lean build + pre-production final project

The founder approved this mode on 6 November 2026:

1. Build one useful end-to-end vertical slice instead of broad disconnected infrastructure.
2. Reuse approved decisions and plans; do not repeat speculative reviews without new evidence.
3. Run each essential local security/data gate once, rerunning only after a relevant change or failure.
4. Make integrations plug-ready with an environment contract, adapter, setup/health check and test.
5. At the point of need, inspect and use authorized skills, CLIs, MCPs and browser/runtime tools.
6. If a required capability is missing, ask the founder once, in plain language, with purpose, cost,
   permission impact and the work that can continue without it.
7. Use only the founder-designated THE SCENES Supabase project for remote verification; do not create a
   separate staging project.
8. Never request secrets in chat. The founder places them in an ignored local file or approved secret
   store, and the agent verifies their presence without printing values.
9. Pre-production access does not authorize production deployment, payments or live customer data.

## Exact next step

Phase 3A Waves 1â€“4 are accepted; the Wave 5 capacity/recovery rehearsal is deferred under ADR-041.

Phase 4 revision 2 is approved for **P4-S1** (code/local ADR-042, 11 November 2026; hosted account-email
configuration on THE SCENES `okdzuqgzgnmmbtjxdaci` ADR-043, 11 November 2026) and for the **code/local
scope of P4-S2 ... P4-S5**, one slice at a time (ADR-044, 11 November 2026). Supabase Auth remains the
token authority.

1. The P4-S1 recovery journey, redirect allowlist, setup checker, tests and documentation are implemented
   and committed.
2. Apply the hosted Auth settings on THE SCENES only â€” URL allowlist plus Resend custom SMTP. The agent
   cannot script these (no Auth tools in the available MCP), so the founder does the dashboard steps.
3. Create the Resend account, verify the domain and place the scoped key in the Supabase project.
4. Run one founder-controlled inbox test, then record connected evidence.
5. P4-S2 (distributed rate limiting) is implemented as code/local work: a stable `RateLimiter`
   interface, HMAC-hashed subjects, bounded memory and fetch-compatible Upstash REST implementations,
   documented policies for signup, login, password reset, join, enrol, complete and the future feedback
   form, and explicit fail-closed/fail-open behaviour. P4-S3 (connected in-app notifications) is also
   implemented as code/local work: an additive migration with owner-only notification/preference tables,
   an atomic audit-trigger that maps `community.joined` and `course.enrolled` to notifications, a
   keyset-paginated connected `/notifications` page, a connected unread badge, and connected preference
   editing in Settings. The local database gate could not run (Docker unavailable), so the live
   RLS/constraint matrix remains owed. P4-S4 (feedback
   channel) and P4-S5 (PWA/installability) follow as code/local slices only, each with its own tests,
   redacted evidence and commit. No provider account, hosted migration application, sending to real
   addresses, deployment or real customer data is authorized. P4-S6 (web push) and P4-S7 (R2 objects)
   are not approved. `docs/PHASE-4-PLAN.md` Â§11 records each remaining provider decision.

The deferred Wave 5 rehearsal must run before any staging load test or public launch.

## Remote project boundary

- final Supabase project: **THE SCENES**;
- project reference: `okdzuqgzgnmmbtjxdaci`;
- current classification: **PRE-PRODUCTION**;
- separate staging project: **will not be created**;
- email confirmation: **enabled and required**;
- current remote schema/migration state: 18 accepted migrations plus the founder-authorized fictional
  catalogue; no learner seed or customer/payment data;
- forbidden: remote reset/drop, real customer data, payment, service-role material in application
  code, production deployment claim and unapproved Git push.

## Checkpoint state

- Founder action needed: **create a Resend API key (Sending access) and a verified sending domain, then
  enter the Resend SMTP values in Supabase Auth on THE SCENES**, then run one inbox test (ADR-043).
  Verified read-only on 19 November 2026: the Resend account exists but has no domain and no API key, and
  Supabase Auth custom SMTP is still off; the Auth URL allowlist holds one local wildcard entry and the
  Site URL is `http://127.0.0.1:5000/login`. Details in `docs/ACCOUNT-EMAIL-SETUP.md`. The Supabase MCP
  here resolves to VOICE SYSTEM and must not be used until corrected. The deferred Wave 5 rehearsal still
  needs Docker/credit before any staging load test or public launch;
- working tree: **clean on `mvp/real-product-onboarding-and-publishing` (2 December 2026)** â€” the MVP
  creator-publishing/onboarding work is committed in four logical commits (`fe452dd` database commands,
  `8b9f7c7` server functions, `6f9f3d5` studio/routes/onboarding wiring, `3d05467` tests), not pushed;
  Phase 4 revision-2 review committed at `9cc91e3`; P4-S1 code/local committed; hosted account-email
  config approved (ADR-043) and pending the founder dashboard/Resend steps; P4-S2 to P4-S5 code/local
  approved (ADR-044), one slice at a time;
- fixture media/copy pass (16 November 2026): real CC0/public-domain covers with provenance in
  `docs/ASSET-PROVENANCE.md`, four real app screenshots on the public landing page, uploadable
  wordmark logos, and "Coming soon" copy replacing internal engineering wording. No provider or
  storage integration is connected; uploads remain preview-only. Targeted verification: typecheck,
  lint, build and 30 Playwright tests passed;
- P4-S2 rate limiting implemented code/local (memory + Upstash adapter, no account or hosted migration);
- P4-S3 connected in-app notifications implemented code/local (additive migration authored but not
  applied; connected page, badge and preferences; fixture behaviour unchanged; Docker DB gate not run);
- ADR-040 documentation checkpoint: `d335749`;
- Wave 1 live-attempt checkpoint: `57eebfe`;
- Wave 1 completion checkpoint: `2d58659`;
- Wave 2 implementation checkpoint: `0389591`;
- Wave 2 completion checkpoint: `7ac5089`;
- Wave 3 foundation checkpoint: `d023fe2`;
- Wave 3 profile/limiter checkpoint: `f5173aa`;
- Wave 4 hosted integration checkpoint: `fdc5c8f`;
- unresolved risks: database lint records one Low-severity unused local variable warning in
  `public.leave_community`; Supabase leaked-password protection requires Pro; **Wave 5
  capacity/recovery evidence is deferred by founder decision (ADR-041)**.
