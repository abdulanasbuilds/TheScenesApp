# The Scenes — Feature Coverage Matrix

**Last updated:** 14 December 2026
**Purpose:** Map every item in the five product pillars to where it is implemented and to the
evidence that proves it works. This is a **status and evidence** document, not a plan. It does not
override `AGENTS.md` or `docs/PROJECT-STATUS.md`.

## How to read this

| Status | Meaning |
| --- | --- |
| **Live (connected)** | Implemented against the server/Supabase surface. Full end-to-end proof runs in the hosted connected suite (`VITE_DATA_MODE=supabase-staging`); in the default fixture preview the catalogue is empty, so catalogue-backed routes 404 by design. |
| **Sandbox (local)** | A fully working local preview slice (fixture catalogue, `localStorage`). It is real, testable code but charges nothing, sends nothing and stores nothing server-side. Every surface says so on the page. |
| **Partial** | Part is working; the remainder is a named, honest gap. |
| **Gap** | Not implemented. Requires a separately approved server slice. |

Evidence column names the test file or command. Unit tests run with `bun run test:unit`; browser
tests run with `npx playwright test` (desktop / tablet / mobile).

---

## Priority 1 — Creator monetisation

Implemented as the local sandbox commerce ledger (`src/features/commerce/`, `localStorage` key
`the-scenes-commerce-v1`). Money is integer minor units (`GHS`). No provider is contacted. A connected,
server-backed equivalent now runs in parallel — see **Connected server layer** below.

| Item | Where | Status | Evidence |
| --- | --- | --- | --- |
| Free and paid communities | `Product` kind `community`; free listing shows "Free" | Sandbox (local) | `tests/unit/commerce-domain.test.ts` (`priceLabel`, free-community quote) · `e2e/commerce.spec.ts` → "sells individual lessons and free or paid communities as products" |
| Paid courses and individual lessons | `Product` kinds `course` + `lesson`; `/marketplace`, `/marketplace/$productId` checkout | Sandbox (local) | same e2e/unit evidence |
| Recurring memberships | `MembershipPlan`, `Subscription`; Memberships tab | Sandbox (local) | `e2e/commerce.spec.ts` (membership MRR in analytics) · `analyticsSnapshot` unit test |
| Creator subscription plans | `memberships-panel.tsx` (plans + pause/activate) | Sandbox (local) | `e2e/commerce.spec.ts`, `tests/unit/commerce-domain.test.ts` |
| Digital product marketplace | `/marketplace`, `/marketplace/$productId`; `/library`, `/library/$slug` | Sandbox (local) | `e2e/commerce.spec.ts` (buy → library unlocks → refund revokes) · `tests/unit/commerce-domain.test.ts` (`libraryItems`, `hasProductAccess`) |
| Purchases unlock content (entitlements) | `libraryItems`/`hasProductAccess` derive access from the order ledger; `/library` + `/library/$slug` | Sandbox (local) | `tests/unit/commerce-domain.test.ts` (paid grants, abandoned never grants, refund revokes) · `e2e/commerce.spec.ts` |
| Coupons and promotional campaigns | `Coupon`, `checkCoupon`; Coupons & affiliates tab | Sandbox (local) | `tests/unit/commerce-domain.test.ts` (coupon rules) · `e2e/commerce.spec.ts` (−GH₵50) |
| Affiliate programme | `Affiliate`, `findAffiliate`, `?ref=` capture | Sandbox (local) | `e2e/commerce.spec.ts` (GH₵120 net after commission) |
| Creator earnings dashboard | `/dashboard/commerce` overview + `/dashboard/analytics` | Sandbox (local) | `e2e/commerce.spec.ts` |
| Refund management | `refundOrder`, `netReversalForRefund`, `refundStateAfter` | Sandbox (local) | `tests/unit/commerce-domain.test.ts` · `e2e/commerce.spec.ts` |
| Withdrawals and transaction history | `Payouts` tab, `checkWithdrawal`, ledger | Sandbox (local) | `tests/unit/commerce-domain.test.ts` · `e2e/commerce.spec.ts` (requested → processing → paid) |

## Priority 2 — Community infrastructure

| Item | Where | Status | Evidence |
| --- | --- | --- | --- |
| Community feeds | `src/features/community/connected-feed.tsx`, `community.functions.ts` | Live (connected) | `tests/unit/community-parity-schemas.test.ts` · `e2e/connected-public.spec.ts` (hosted) |
| Posts, comments and replies | `connected-post-thread.tsx`; `createCommunityPostSchema`, `commentSchema` | Live (connected) | `tests/unit/creator-community-posts.test.ts`; post routes `c/$communityId/posts/*` |
| Likes and reactions | `reactionSchema`, `toggleCommunityPostReaction` | Live (connected) | `tests/unit/community-parity-schemas.test.ts` · `e2e/connected-public.spec.ts` |
| Member profiles | `c/$communityId/members/$memberId.tsx`, `members.tsx` | Live (connected) | `tests/unit/creator-member-directory.test.ts` |
| Direct messaging | Connected: `src/server/services/messaging.service.server.ts`, `src/features/messaging/connected-workspace.tsx`, routes `/messages`, `/messages/$conversationId` branch on `resolveRuntimeDataMode()`. New messages arrive without a reload over the authenticated SSE stream. Sandbox preview retained. | Live (connected) + Sandbox (local) | `tests/unit/messaging-domain.test.ts`, `messaging-wire.test.ts` · `e2e/messaging.spec.ts` (sandbox) · `e2e/connected-realtime.spec.ts` (instant DM + live notification) |
| Events and live sessions | `src/features/events/`, `c/$communityId/events/$eventId.tsx` (join window in `contracts.ts`), `/dashboard/events` | Live (connected) | `tests/unit/mvp-live-sessions-notifications.test.ts`, `event-ics.test.ts`, `live-session-join-window.test.ts` · `e2e/connected-live-sessions.spec.ts` |
| Member roles and permissions | `membershipDecisionSchema`, `myMembershipResultSchema.role`; `/dashboard/members` role filter; `c/.../members` | Live (connected) | `tests/unit/mvp-membership-requests.test.ts`, `creator-member-directory.test.ts` |
| Moderation tools | Course-board pin/delete/remove plus learner reports and a creator review queue (`discussions/domain.ts`, `creator-panel.tsx`); connected pin/moderate in `connected-post-thread.tsx` | Sandbox (local) + Live (connected) | `tests/unit/discussions-domain.test.ts` (report rules) · `e2e/discussions.spec.ts` (report → remove/dismiss) |
| Notifications | `src/features/notifications/`, `/notifications` | Live (connected) | `tests/unit/p4-s3-notifications.test.ts`, `mvp-live-sessions-notifications.test.ts`; Web Push `p4-s6-web-push.test.ts` |
| Search and discovery | `/search`, `/explore`, `src/features/discovery/trending.tsx` | Live (connected) | `tests/unit/mvp-discovery-and-headers.test.ts` · `e2e/critical-flows.spec.ts` (search honesty) |

## Priority 3 — Learning infrastructure

| Item | Where | Status | Evidence |
| --- | --- | --- | --- |
| Course modules and lessons | `src/features/learning/contracts.ts`; `c/$communityId/classroom/$courseId` | Live (connected) | `tests/unit/wave4-learning-schemas.test.ts` |
| Video and document resources | `connectedLessonBlockSchema` (video + `resources`) | Live (connected) | `tests/unit/wave4-learning-schemas.test.ts` |
| Course progress tracking | `completedLessons` in `app-store.tsx`; `/my-learning`; classroom progress | Live (connected) | `e2e/critical-flows.spec.ts`; progress math in classroom route |
| Quizzes and assessments | `src/features/assessments/`, routes `/assessments`, `/assessments/$quizId` | Sandbox (local) | `tests/unit/assessments-domain.test.ts` · `e2e/assessments.spec.ts` |
| Certificates | `/certificates`, `/certificates/$code`; `buildCertificate`, `certificateCode` | Sandbox (local) | `tests/unit/assessments-domain.test.ts` · `e2e/assessments.spec.ts` |
| Course discussions | `src/features/discussions/`, routes `/discussions`, `/discussions/$postId`; creator moderation at `/dashboard/discussions` | Sandbox (local) | `tests/unit/discussions-domain.test.ts` · `e2e/discussions.spec.ts` |
| Learning paths | Assessments group quizzes by `courseSlug`; `/assessments` path cards; connected courses | Sandbox (local) + Live (connected) | `e2e/assessments.spec.ts` · `tests/unit/wave4-learning-schemas.test.ts` |
| Drip content | `lessonReleaseSchema.unlockAfterDays`; `dashboard/courses.tsx` drip control; lesson lock UI | Live (connected) | `tests/unit/wave4-learning-schemas.test.ts` |

## Priority 4 — Creator business tools

Implemented in the commerce sandbox panels (`analytics-panel.tsx`, `growth-panel.tsx`,
`marketing-panel.tsx`, `orders-panel.tsx`).

| Item | Where | Status | Evidence |
| --- | --- | --- | --- |
| Sales analytics | `/dashboard/analytics`; `analyticsSnapshot`, `revenueSeries`, `topProducts` | Sandbox (local) | `tests/unit/commerce-domain.test.ts` · `e2e/commerce.spec.ts` |
| Customer management | `buildCustomers`; Customers table; `saveCustomerNote` (tags + note) | Sandbox (local) | `tests/unit/commerce-domain.test.ts` · `e2e/commerce.spec.ts` |
| Revenue reports | Overview + analytics summaries (`summariseSales`, refund rate, MRR) | Sandbox (local) | `tests/unit/commerce-domain.test.ts` · `e2e/commerce.spec.ts` |
| Landing pages | `/dashboard/growth`; public `/l/$slug` with visit/conversion tracking | Sandbox (local) | `e2e/commerce.spec.ts` → "publishes a landing page and tracks its visit" |
| Custom domains | `CommerceSettings.customDomain` / `domainStatus` in growth panel | Sandbox (local) | `e2e/commerce.spec.ts` → "configures channels…" (Save domain → Pending DNS → Verified; DNS is not changed) |
| Email/WhatsApp notifications | `Automation.channel` (`email`/`whatsapp`/`in-app`) in growth panel | Sandbox (local) | same e2e test (sender and WhatsApp number saved, channels shown Ready) |
| Abandoned checkout recovery | `recordAbandonment` on email blur; `AbandonedCheckout`; `sendRecovery` closes the queue | Sandbox (local) | same e2e test (2 waiting → recovered 2 · GH₵360) |
| Integrations and webhooks | `Webhook`, `WebhookEvent`; add + send-test in growth panel | Sandbox (local) | same e2e test (endpoint added → Send test → Delivered · 1 test delivery) |

---

## Connected server layer (added 14 December 2026)

A server-backed implementation now runs in parallel with each sandbox slice. The connected routes
branch on `resolveRuntimeDataMode()`: in `fixtures` mode they keep the local preview; in a connected
mode they read and write Supabase. Migrations `mvp_0036`–`mvp_0040` are applied to the staging
project.

| Area | Where | Status | Evidence |
| --- | --- | --- | --- |
| Marketplace & checkout | `src/features/commerce/connected.tsx`, `src/server/services/commerce.service.server.ts`, `/marketplace`, `/marketplace/$productId`, `/checkout/complete` | Integration-ready | `tests/unit/commerce-domain.test.ts`, `payment-provider.test.ts` · `bun run typecheck` |
| Payment providers | `src/server/payments/payment-provider.server.ts` (Paystack + Flutterwave adapters) | Integration-ready | `tests/unit/payment-provider.test.ts` (money conversion, HMAC/webhook verify) |
| Webhooks | `src/routes/api/webhooks/paystack.ts`, `flutterwave.ts` | Integration-ready | routes answer `503` while unconfigured so the provider retries |
| Refunds, payouts & entitlements | `requestPayout` executes the processor transfer (Paystack recipient→transfer, Flutterwave single `POST /v3/transfers`); `commerce_set_payout_status` + `commerce_*` RPCs (service-role only); transfer webhooks settle the payout | Integration-ready | `supabase/migrations/2026121417*_mvp_0037_commerce.sql`, `..._0038_...` · `tests/unit/payment-provider.test.ts` (payout bodies, transfer-event parsing) |
| Paid delivery privacy | `delivery_url`/`delivery_key` withheld from client roles; public marketplace reads project through `private.commerce_product_public_json`; a buyer reads their own paid link only through `list_my_entitlements` | Live (connected) | `supabase/migrations/20261214200000_mvp_0040_commerce_delivery_privacy.sql` · `tests/unit/commerce-delivery-privacy.test.ts` |
| Commerce media | `src/server/r2.server.ts`, `media.service.server.ts`, `MEDIA` R2 binding | Live (binding) | `wrangler.jsonc` (`thescenes-media`) |
| Live-session provider + reminders | `src/features/events/event-management.tsx`, `mvp_0032`, `mvp_0033`, `mvp_0039` | Live (connected) | `tests/unit/mvp-live-sessions-notifications.test.ts` |
| Integrations page | `src/routes/dashboard/integrations.tsx`, `src/features/integrations/` | Live (connected) | `bun run typecheck`, `npx eslint . --quiet` |
| Real-time delivery | `src/routes/api/realtime/stream.ts` (Server-Sent Events), loop in `src/features/realtime/stream-core.ts`, client `src/features/realtime/use-live-updates.ts` | Live (connected) | `tests/unit/realtime-delivery.test.ts`, `realtime-stream-core.test.ts` · `e2e/messaging.spec.ts` (endpoint is auth-protected) · `e2e/connected-realtime.spec.ts` |

"Integration-ready" means the code, environment contract, adapters, migrations and tests exist and
fail closed while unconfigured. Live charges begin only after the platform operator adds
`PAYSTACK_*`, `FLUTTERWAVE_*` and `SUPABASE_SERVICE_ROLE_KEY` to the ignored env file / platform
secret store. No fake provider success is ever produced.

## Boundary

`TheScenesApp/AGENTS.md` (pre-request) forbade production payments, webhooks and the marketplace. The
founder's current explicit request supersedes that for this build; the connected layer is written to
that request. The **sandbox previews** described above still exist and still charge nothing, send
nothing and store nothing server-side. The **connected layer** writes real rows to Supabase and calls
the real provider APIs — it stays inactive until the operator supplies provider keys, so no card is
charged and no money moves in the current unconfigured state.

## Known gaps (each needs its own approved slice or operator input)

1. Live payment charges require operator-supplied Paystack/Flutterwave keys and the service-role key.
2. Fulfilment, refunds and payout transitions are service-role only and have no admin UI; a creator
   requests a payout from their own earnings and it is executed immediately through the connected
   processor. Transfers that a processor holds for OTP/approval stay `processing` until its webhook
   settles them.
3. Report/abuse moderation backend.
4. WhatsApp, email and custom-domain integrations are deliberately **Coming Soon** (creator-owned
   accounts) and are shown as such on `/dashboard/integrations` and `/help`.

## How to reproduce the evidence

```bash
bun run typecheck
bun run test:unit            # domain + schema tests
bun run lint
bun run build
npx playwright test          # desktop, tablet, mobile
```

The fixture suite above runs anywhere. The **connected** browser suites
(`connected-realtime`, `connected-live-sessions`, `connected-public`, `auth-flow`) need a runnable
connected stack and are skipped automatically otherwise: they require
`VITE_DATA_MODE=supabase-local` (or `supabase-staging` for the public one) plus a reachable database,
and local confirmation disabled. In the default fixture preview they appear as **skipped**, never as
passed. The public community-home projection additionally needs media storage (the R2 binding on the
deployed Worker) so a community can be published; without it those assertions skip with that reason.
