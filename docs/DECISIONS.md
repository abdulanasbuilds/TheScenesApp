# The Scenes — Architecture Decision Register

Use this file for durable decisions.

## ADR-001 — Project identity

Status: Accepted

The product name is **The Scenes**.

## ADR-002 — Product scope

Status: Accepted

The Scenes is broader than AI. AI is a flagship category, not the boundary of the company.

## ADR-003 — Competitor relationship

Status: Accepted

Use Skool/Circle/Kajabi and similar products as references and benchmarks. Do not build a one-to-one clone.

## ADR-004 — Public landing page

Status: Accepted

The Scenes has a dedicated marketing landing page. Authenticated discovery/home is a separate surface.

## ADR-005 — Frontend first

Status: Accepted

Design and build the frontend with deterministic fixtures before production authentication, database, RLS, payments, and third-party integrations.

## ADR-006 — Provider abstraction

Status: Accepted

External service integrations are isolated behind internal adapters.

## ADR-007 — Payments

Status: Deferred

Payment processor selection and implementation are intentionally held.

## ADR-008 — Mobile first

Status: Accepted

Mobile is a primary design target.

## ADR-009 — Storage

Status: Conditional direction (updated 4 November 2026)

If a later approved feature requires platform-managed objects, Cloudflare R2 is the preferred
object-storage candidate behind an internal adapter. ADR-029 excludes native creator video/file/live
hosting from the launch base plans. R2 must not be treated as authorization for creator storage,
storage referral rewards or early Phase 4/6 implementation.

## ADR-010 — Email

Status: Accepted direction

Resend is for important transactional email.

## ADR-011 — Search

Status: Deferred

Start with PostgreSQL/Supabase full-text capabilities. Add dedicated/AI-assisted search only when evidence justifies the complexity.

## ADR-012 — PWA

Status: Accepted direction

Support installability and user-consented web push where platform/browser capabilities allow.

## ADR-013 — Agent governance

Status: Accepted

`AGENTS.md` is the single universal agent contract. All other project docs are supporting context.

## ADR-014 — Referral rewards

Status: Accepted direction

Referral rewards are platform entitlements, not cash, and not guaranteed provider capacity.

## ADR-015 — Free-tier pooling

Status: Rejected as a blanket strategy

Do not build account-farming or automated free-tier evasion.

Provider account pools may exist only for legitimately controlled/approved accounts and only where provider terms allow the arrangement.

## ADR-016 — Quota model

Status: Accepted

Use separate ledgers for:

- referral eligibility;
- creator entitlements;
- creator usage;
- provider account usage.

Never equate a referral reward with an infrastructure quota.

## ADR-017 — Secret storage

Status: Accepted

Never store raw provider API secrets in ordinary application database rows such as `api_credentials JSONB`. Store secret references in metadata and keep credentials in approved secret storage/environment configuration.

## ADR-018 — Live failover

Status: Accepted direction

Provider failover is session-level. Do not promise transparent mid-session SDK switching between unrelated realtime providers.

## ADR-019 — Product requirements registry

Status: Accepted

`docs/PRODUCT-REQUIREMENTS.md` is the canonical feature source of truth. All requirements receive a stable ID (TS-*) and a classification (CORE NOW, CORE LATER, DEFERRED, NEEDS DECISION, LEGACY IMPL DETAIL, REJECTED).

## ADR-020 — Feature traceability

Status: Accepted

`docs/FEATURE-MATRIX.md` tracks every major feature from requirement through design, implementation, testing, and release. Status changes are recorded in Git commits.

## ADR-021 — Open decisions register

Status: Accepted

Unclear or unresolved product/business questions are recorded in `docs/OPEN-PRODUCT-DECISIONS.md` with historical wording, affected architecture, and current assumptions. Agents must not invent answers.

## ADR-022 — Legacy isolation

Status: Accepted

Code from earlier product iterations in Git history is reference material. It must not be merged, restored, or copy-pasted without adaptation to the current architecture, naming, and security rules.

## ADR-023 — Documentation gate before implementation

Status: Accepted

The complete documentation foundation (product requirements, feature matrix, open decisions, architecture context, security rules, phase boundaries) must be established and reviewed before Phase 1 design work begins.

## ADR-024 — Broad category taxonomy

Status: Accepted

Categories are data-driven and expandable. AI is a flagship launch category, not the only category. The architecture must support adding categories without code changes. Initial categories may include: AI, Design, Web + Product, Business + Freelancing, Content, and others approved at launch.

## ADR-025 — Gamification purpose

Status: Accepted direction

Gamification mechanisms (points, milestones, badges) must be connected to meaningful learning, participation, or contribution outcomes. Decorative or anxiety-inducing gamification is not acceptable. Streaks specifically require product decision (OPD-005).

## ADR-026 — Code syntax highlighting

Status: Accepted

Code syntax highlighting is implemented through a reusable content rendering layer, not duplicated in every screen. It supports courses, lessons, posts, comments, workflows, and resources.

## ADR-027 — Private messaging

Status: Accepted direction

Private messaging (Phase 5) must be permission-aware with moderation, blocking, reporting, notification controls, and abuse prevention. It must not become an unmoderated security/privacy hole.

## ADR-028 — Multi-tenancy preparedness

Status: Accepted direction

The architecture must not block future multi-tenancy (organizations, private academies, creator-owned spaces) even though it is Phase 10. Data models should use patterns that allow tenant isolation to be added without full restructuring.

## ADR-029 — Launch media and file-hosting model

Status: Accepted (4 November 2026)

Free, Pro and Pro Plus use approved external video, file and live-session links at launch. (Plan names
are now Free, Creator and Studio under ADR-047; this hosting decision is unchanged.) Native
video hosting, native file hosting and native live streaming are not included in the base plans.
This supersedes the 300 GB / 1 TB native-hosting allowances recorded in RES-002.

Native hosting may be reconsidered later, but only through a new cost, quota, security and provider
decision. It must not be assumed to be a launch feature or referral reward.

## ADR-030 — Launch plan prices and sales fees

Status: **Superseded by ADR-047 (19 November 2026).** Originally accepted 4 November 2026.

- Free: $0 per month.
- Pro: $19 USD / GH₵300 per month.
- Pro Plus: $39 USD / GH₵620 per month.
- Pro and Pro Plus platform fee: 3% on sales (existing RES-004).
- Free-plan platform fee: 7% on sales.

The paid-plan prices assume ADR-029 (external hosting) and remain subject to a current cost-model
check against the project's minimum 70% margin rule before payment implementation.

## ADR-031 — Instant-withdrawal fee direction

Status: Accepted business direction; implementation deferred (4 November 2026)

The platform fee for an instant withdrawal is 1% plus GH₵1. Any payment-provider transfer fee is
passed to the creator rather than absorbed by The Scenes. Provider selection remains on hold, so
the exact fee presentation and calculation must be revalidated against the chosen provider's
current terms before Phase 7 implementation.

## ADR-032 — Infrastructure budget posture

Status: Accepted direction (4 November 2026)

- Cloudflare remains on the free tier during the current stage. Upgrade only when measured runtime,
  traffic or product requirements justify it.
- A free data-platform tier may be used for development only. No production data-platform plan has
  been approved.

Free-tier availability is not a production architecture guarantee. Production limits, backups,
recovery, support and cost must be reviewed before launch.

## ADR-033 — Data-platform evaluation before Phase 3

Status: Accepted for local proof-of-fit; production decision deferred (4 November 2026)

Before selecting the production data platform, perform a current, evidence-based comparison of the
product's data model and candidate tools, including whether Supabase is the best fit. The evaluation
must cover relational integrity, authentication, authorization/RLS, realtime, storage boundaries,
local development, migrations, backups/recovery, portability, regional performance, operational
burden and total cost. Development may use a free tier, but research does not authorize a production
account or integration.

`docs/DATA-LAYER-RESEARCH.md` completed that comparison. The founder approved Supabase for a bounded,
local-only Phase 3 proof-of-fit, with Neon retained as the runner-up. This is not permission to create
a remote project, add hosted credentials or select a production plan. Free tiers remain development-
only; production provider confirmation, region, backup objectives and budget remain approval gates.

## ADR-034 — Payments remain on hold

Status: Deferred (confirmed 4 November 2026)

Payment-provider selection and implementation remain intentionally on hold. Paystack, Stripe,
Flutterwave or any other provider must not be treated as selected. This confirms ADR-007 and the
phase boundary in `AGENTS.md`.

## ADR-035 — Phase 3 first vertical slice

Status: Accepted; implementation waits for remaining Gate A safety work (4 November 2026)

The first Phase 3 proof-of-fit slice is:

sign up/login → profile → community membership → course enrolment → lesson completion → reload and
observe persisted progress.

It is local-only. It does not authorize a remote Supabase project, production data, payments,
provider email, native storage/video/live, deployment or later-phase schemas.

## ADR-036 — Mandatory planning and long-term scale gate

Status: Accepted (4 November 2026)

Every phase must have a documented, reviewed and founder-approved specification before
implementation. The required contents and evidence are defined in `docs/PHASE-PLANNING-GATE.md`.

The long-term architecture direction is millions of registered accounts over time, not millions of
simultaneous users. Designs must avoid known scaling dead ends and define measurable staged capacity,
latency, reliability, cost and recovery targets. No document or agent may guarantee issue-free scale;
claims require representative load, failure and restore evidence under stated conditions.

## ADR-037 — Phase 3 revision-2 implementation boundary

Status: Superseded by ADR-038 after independent review (5 November 2026)

The Phase 3 specification and file-by-file plan were reviewed against the current frontend and current
official TanStack Start/Supabase guidance. Revision 2 corrects the session, CSRF, cache/cookie, RLS,
grants, private-community, atomic command, audit, seed, serialization, testing and numeric proof gaps
recorded in `docs/PHASE-3-PLAN-REVIEW.md`.

The founder's 5 November instruction approves implementation only after the review fixes and Gate A
evidence. The authorized target is a local Supabase proof with no hosted project, hosted credentials,
production data, deployment, payment, email, file/video/live, referral, marketplace or AI action.

The authorized history scan then found legacy hosted Supabase/JWT material, including a historical
service-key variable. Therefore Wave 1 remains blocked until the account owner confirms revocation or
rotation. The current working tree scan is clean. This credential response does not authorize a Git
history rewrite or any remote provider/GitHub settings mutation.

## ADR-038 — Phase 3A revision-3 re-planning boundary

Status: Proposed; re-review and founder approval required (5 November 2026)

Five independent read-only reviews found that revision 2 left material behavior to be invented during
implementation: identity/onboarding coherence, field-level curriculum access, cross-workspace
constraints, exact DDL/lifecycle, deterministic catalogue actors, Auth-trigger privilege, fixture/local
mode separation, local network isolation, cookie/logout behavior, error containment, affected files,
test/CI/load harnesses and recovery semantics.

Revision 3 is now the proposed implementation contract:

- `docs/PHASE-3-REVISION-3-SPEC.md`;
- `docs/PHASE-3-DATA-AUTHORIZATION-CONTRACT.md`;
- `docs/PHASE-3-IMPLEMENTATION-PLAN-R3.md`;
- `docs/PHASE-3-VERIFICATION-RUNBOOK.md`;
- `docs/PHASE-3-REVISION-3-REVIEW.md`.

The founder subsequently approved the six revision-3 product rules and isolated local implementation;
see ADR-039. Final technical re-review and local isolation evidence still gate implementation. No
hosted action, deployment or production use is approved.

## ADR-039 — Fresh-provider accounts, local-first testing, and legacy retirement

Status: Accepted (5 November 2026)

The founder approved these environment/provider rules:

1. Old Supabase/provider accounts, projects and credentials are retired and must never be copied,
   tested, reused or migrated into new work.
2. Phase 3A uses a completely isolated local Supabase stack and fictional data for implementation and
   verification. No hosted account is needed for this proof.
3. When a later approved phase genuinely needs hosted/staging/production integration, it uses a new
   business-controlled account and newly generated credentials for that environment.
4. Local testing, security checks, recovery rehearsal and controlled staging evidence happen before
   production approval. A provider direction is not permission to create a production resource.
5. If a retired legacy hosted project still exists, its revocation/deletion and log review remain an
   urgent parallel incident action. By explicit founder decision this does not block credential-free,
   loopback-isolated local work, but it blocks reuse and every hosted/production promotion.
6. The founder approved the revision-3 product rules: listed/public/open self-join; membership loss
   locks included content while preserving progress; allowed rejoin restores access; Phase 3A courses
   are community-scoped; creator selection is intent/preview only; later-phase surfaces remain clearly
   fixture-labelled.

## ADR-040 — Lean integration-ready build and staged activation

Status: Accepted (6 November 2026)

The founder selected a credit-efficient build mode for every remaining phase:

1. Build the smallest useful end-to-end vertical slice. Reuse accepted specifications and evidence;
   do not repeat broad planning or independent review without new material evidence or a scope change.
2. Keep the minimum local tests needed to prove data, authorization, secret and failure boundaries.
   Run an unchanged expensive gate once per promotion point rather than once per agent/session.
3. Make each external integration plug-ready before requesting access: environment contract, adapter,
   safe missing-config behavior, setup/health check, tests, verification and rollback instructions.
4. At the point of need, inspect authorized skills, CLIs, MCPs, browser/runtime and provider tools.
   Use available capabilities automatically. Ask once for any missing required capability, explaining
   its purpose, cost, permissions and which work can continue without it.
5. Never request or accept secrets in chat, source control or documentation. Name variables and direct
   the founder to an ignored local environment file or approved secret store; verify only presence and
   behavior, never print values.
6. After the relevant local gate passes and the integration is ready, the agent may request explicit
   approval to create or connect a **new business-controlled staging** resource. The request must state
   the remote mutations, cost, verification and rollback. Retired accounts and credentials remain
   permanently forbidden.
7. Staging authorization never implies production, deployment, payments, live customer data or other
   irreversible/high-impact actions. Those retain their separate phase and approval gates.

This ADR changes execution sequence and credit discipline, not the security baseline. It supersedes
older wording that required another speculative Phase 3A review before implementation. Executable
local and staging evidence now decides promotion. It narrows ADR-039's blanket hosted hold only enough
to permit a later explicitly approved fresh staging resource; production remains unapproved.

## ADR-041 — Phase 3A slice accepted; Wave 5 capacity/recovery deferred; Phase 4 opened for planning

Status: Accepted (9 November 2026)

Phase 3A Waves 1–4 are implemented and independently verified on the hosted THE SCENES pre-production
project:

- 18 migrations applied; RLS, grants, triggers, commands and functions verified; no Critical/High
  advisor finding; no health finding;
- hosted Auth email-confirmation journey exercised in a real inbox;
- Wave 3 closure: 27 negative authorization tests;
- Wave 4 connected catalogue and learning slice: public discovery, community, classroom, lesson and
  My Learning routes read real rows under RLS; protected lesson bodies stay hidden until membership
  plus enrolment; anonymous membership mutations return `401`;
- verified: lint, typecheck, 177 unit tests, client/server boundary scan, production build, 26 fixture
  browser checks, and 12 hosted public connected browser checks across desktop, tablet and mobile;
- the committed checkpoint is `fdc5c8f`.

Wave 5 (the mandatory capacity, recovery and acceptance rehearsal) is **not executed**. Per
`docs/PHASE-3-VERIFICATION-RUNBOOK.md` §9–§11 it is defined as a **local-only** rehearsal: the
deterministic generator refuses hosted/non-loopback targets, the load harness requires
`VITE_DATA_MODE=supabase-local` with local `wrangler`, the load driver is loopback-gated, and recovery
requires a second isolated local Supabase stack. The harness (`phase3:generate-data`,
`phase3:query-plans`, `phase3:load`, `phase3:recover`, `phase3:serve`, `src/routes/phase3-load.tsx`) is
not yet implemented, and the Docker engine was unavailable during this decision.

Decision (founder, 9 November 2026):

1. Accept the Phase 3A **learning vertical slice** as complete-for-now. It is "accepted with deferred
   capacity evidence", not a claim of production readiness.
2. Formally **defer** the Wave 5 rehearsal — deterministic representative dataset, 25-operation/second
   sustained workload, burst and 30-second recovery measurement, `EXPLAIN (ANALYZE, BUFFERS)` manifest,
   allowlisted data-only restore rehearsal, and portability export — as a documented residual risk.
3. Open **Phase 4 (Email, files, notifications)** in the **Planning** state only. No Phase 4
   implementation begins until its specification passes `docs/PHASE-PLANNING-GATE.md` and the founder
   approves the scope and provider accounts.

Consequences:

- The deferred Wave 5 rehearsal becomes a **mandatory precondition** before any staging load test,
  before any real public launch, and before any scale/capacity claim in Phase 6 or Phase 10.
- The deferral is a scope deviation approved by the founder; it does not mark every Phase 3 exit
  criterion as met.
- No production, remote-staging, provider, payment or deployment authorization is granted by this ADR.
- Re-review triggers: Docker becomes available; credit allows building the harness; a staging resource
  is proposed; a load, recovery or scale claim is requested.

Durable record: `docs/PROJECT-STATUS.md` (current checkpoint), `docs/PHASE-4-PLAN.md` revision 2 and
`docs/PHASE-4-PLAN-REVIEW.md` (ready for founder review; not approved for implementation).

## ADR-042 — Phase 4 revision 2 approved for P4-S1 (code/local only)

Status: Accepted (11 November 2026)

The founder approved `docs/PHASE-4-PLAN.md` revision 2 dated 11 November 2026 for exactly one vertical
slice:

- **Approved slice:** P4-S1 — Account email and password recovery.
- **Approved remote actions:** NONE. No Resend account, domain, key, Supabase Auth SMTP change, hosted
  migration, hosted configuration, message, push subscription or deployment is authorized.
- **Approved providers/accounts:** NONE. Resend remains the planned provider only, to be configured as
  Supabase Auth custom SMTP after a later separate approval.
- **Production actions authorized:** NONE.
- **Real customer data authorized:** NO.
- **Deployment authorized:** NO.

Scope of this approval:

1. Supabase Auth remains the sole confirmation/recovery token authority. No application-built tokens,
   links, admin keys or custom SMTP calls are permitted.
2. The application may add `/forgot-password` wiring and a recovery-only `/reset-password` route through
   the existing repository/service/server-function boundary, using the existing user-scoped SSR client.
3. Recovery requests must return the same acknowledgement for known and unknown accounts, use the
   existing strict redirect allowlist/origin checks, strip recovery parameters from the visible URL and
   never log email addresses, tokens, recovery codes or provider response bodies.
4. Accessible email-template and provider configuration documentation plus a setup checker that reports
   variable/template names and state only may be added. No secret value is read, printed or committed.
5. The unit/fixture verification set may run. Connected/hosted recovery verification is **not** run
   under this approval and must be requested separately after Resend/Supabase SMTP is approved.
6. Every other Phase 4 slice (P4-S2 … P4-S7) remains planned, conditional or deferred exactly as
   recorded in `docs/PHASE-4-PLAN.md`.

Consequences and limits:

- ADR-041 Wave 5 capacity/recovery evidence remains deferred and continues to block any staging load
  test, public launch or scale claim.
- This is not permission to enable email delivery, claim delivery, deploy, use real customer data, or
  touch any Supabase project other than the approved pre-production project
  `okdzuqgzgnmmbtjxdaci` under a later explicit approval.
- Re-review triggers: any provider account/configuration, hosted mutation, real-inbox verification,
  deployment, scope expansion to another slice, or a change to the recovery data/security model.

Durable record: `docs/PHASE-4-PLAN.md` §12 (approval record), `docs/PROJECT-STATUS.md`,
`docs/PHASES.md` and `docs/INTEGRATIONS.md`.

## ADR-043 — P4-S1 hosted account-email configuration approved on THE SCENES

Status: Accepted (11 November 2026)

The founder approved configuring hosted account-email settings for P4-S1 on the approved
pre-production project THE SCENES (`okdzuqgzgnmmbtjxdaci`) only. This supersedes ADR-042's
"remote actions: NONE" **only** for the exact actions listed here.

Authorized remote actions:

1. **Supabase Auth → URL Configuration** — set the Site URL and allow the redirect URLs the app
   actually sends. While the app runs locally at `http://127.0.0.1:5000` in `supabase-staging` mode,
   those are `http://127.0.0.1:5000/auth/confirm` and `http://127.0.0.1:5000/reset-password`. If an
   HTTPS app host is later approved, add its `/auth/confirm` and `/reset-password` URLs.
2. **Supabase Auth → SMTP Settings** — configure Resend custom SMTP (host, port, username, scoped
   API key) and a verified sending domain.
3. **Application environment** — point the app at hosted staging via the ignored `.env.staging.local`
   (`VITE_DATA_MODE=supabase-staging`,
   `VITE_SUPABASE_URL=https://okdzuqgzgnmmbtjxdaci.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=<
sb_publishable_...>`).

Not authorized:

- No database migration or schema change; P4-S1 requires none.
- No production action, deployment, real customer data or payment.
- Never touch VOICE SYSTEM (`extdmvwwvgqstoayzhhy`) or any other Supabase project.
- No secret may be pasted in chat, committed or printed.

Conditions and blockers:

- The Supabase MCP available in this session resolves to VOICE SYSTEM, not THE SCENES, because a
  global OpenCode config defines the `supabase` server against `extdmvwwvgqstoayzhhy`. It must not be
  used for this work until its `project_ref` is corrected and the target is verified read-only.
- Resend account, verified domain and SMTP credentials are still required; creating them is a founder
  action and is not performed by the agent.
- Verification requires one founder-controlled inbox test after the dashboard settings are applied.

Consequences:

- Every other P4-S1 limit and every other Phase 4 slice remains unchanged.
- ADR-041 Wave 5 remains deferred and blocks load/launch/scale claims.

Durable record: `docs/ACCOUNT-EMAIL-SETUP.md`, `docs/PHASE-4-PLAN.md` §12, `docs/PROJECT-STATUS.md`,
`docs/PHASES.md` and `docs/INTEGRATIONS.md`.

## ADR-044 — Phase 4 P4-S2 ... P4-S5 code/local scope pre-approved (one at a time)

Status: Accepted (11 November 2026)

The founder pre-approved the **code/local scope** of the next four Phase 4 slices, to be implemented
**one at a time**, each with its own tests, redacted evidence and commit:

- P4-S2 — Distributed rate limiting;
- P4-S3 — Connected in-app notifications;
- P4-S4 — Replaceable feedback channel;
- P4-S5 — PWA/installability and low-bandwidth shell.

Approved remote actions: **NONE.**

- No provider account (Upstash Redis, Telegram, Web Push/VAPID), no hosted migration application, no
  sending to real addresses, no real push subscriptions, no object-storage mutation, no deployment.
- P4-S3's additive migration may be **written and tested locally/fixture only**; applying it to
  `okdzuqgzgnmmbtjxdaci` is a separate approval.
- P4-S6 (web push) and P4-S7 (R2 objects) are **not** approved.
- Never touch VOICE SYSTEM (`extdmvwwvgqstoayzhhy`) or any project other than the approved pre-production
  project.

Conditions:

- One slice per change set; no slice may be merged with another.
- Adapters sit behind a stable interface; memory/fixture implementations are preserved; a configured
  integration fails safe and never silently falls back to fixtures.
- No secrets or service-role material in client code; owner-only RLS where new data is added.
- ADR-041 Wave 5 remains deferred and continues to block load/launch/scale claims.

Re-review triggers: a provider account, hosted migration, real message/subscription, deployment, scope
expansion, or a data/security-model change for any of these slices.

Durable record: `docs/PHASE-4-PLAN.md` §12, `docs/PROJECT-STATUS.md`, `docs/PHASES.md` and
`docs/INTEGRATIONS.md`.

## ADR-045 — Runtime configuration is deployment-driven and fails closed

Status: Accepted (11 November 2026)

Context: the application is deployed to Cloudflare Workers, where configuration is supplied as
dashboard variables and secrets. The previous implementation read only `process.env` and resolved the
data mode from a build-time module (`src/lib/data-mode.ts`), so a deployment could not be configured
without rebuilding, and a misconfigured connected build could silently render fixtures.

Decision:

1. The server reads a **merged runtime environment**: `process.env` overlaid by Cloudflare's
   `globalThis.__env__` bindings (assigned by the Nitro `cloudflare-module` preset on every request).
   Binding values win; only string values are read. Implemented in
   `src/server/runtime-env.server.ts`.
2. The **server resolves `dataMode`** on every request and delivers it to the client. The build-time
   `src/lib/data-mode.ts` module is removed; components read the mode through `useDataMode()`, and
   route loaders call `resolveRuntimeConfiguration()` / `resolveRuntimeDataMode()`.
3. A missing `VITE_DATA_MODE` means fixtures (documented default). A **present but invalid** mode, or a
   connected mode with missing values, is **not** silently downgraded: the root renders a
   `Configuration required` screen listing variable names only, and the server reports `misconfigured`.
4. A read-only **integration health** report (`inspectIntegrations`) exposes each integration by name
   and state with required variable **names** only. It is rendered in Settings → Account for connected
   modes. `ok` is false only when an expected integration is `misconfigured`.
5. Web push (P4-S6), platform object storage (P4-S7) and application-originated email (Resend) are
   reported `disabled` with the variable names they would read, so adding keys alone never implies
   activation. Account email is owned by Supabase Auth custom SMTP, not the app runtime.
6. `vite.config.ts` publishes `loadEnv(..., "VITE_")` into `process.env` for local development (an
   existing environment value always wins) while keeping the `import.meta.env` define.

Consequences:

- Deployment configuration lives in the Cloudflare dashboard; no rebuild is needed to change modes.
- Misconfiguration is explicit and safe; fixture and connected modes never blur.
- `docs/CLOUDFLARE-DEPLOYMENT.md` becomes the operator contract for variables, verification and rollback.
- No secret is inlined into the client bundle; only documented `VITE_` values reach the browser.

Re-review triggers: a second hosting target, a new required secret, or any change that would make a
connected mode fall back automatically.

Durable record: `docs/CLOUDFLARE-DEPLOYMENT.md`, `.env.example`, `docs/PROJECT-STATUS.md`,
`docs/INTEGRATIONS.md`.

## ADR-046 — Founder working and integration mode

Status: Accepted (13 November 2026)

The founder set the following standing working mode for every agent on The Scenes:

1. **Local-first; Docker is not a blocker.** Work stays in the local project folder and is synced to
   the GitHub repository (`origin/main`) when needed. Missing local database verification is deferred
   until a connected capability exists; it no longer counts as a blocker for continuing approved
   local code work.
2. **Hosted actions run when the founder connects the tools.** Database and provider integrations
   stay local until the necessary APIs, CLIs, MCPs or skills are connected and the target is
   approved; pending hosted actions (for example applying the P4-S3 notification migration to THE
   SCENES) may then be executed against the designated location only.
3. **The founder creates provider accounts himself.** Resend, Upstash Redis, the Telegram bot and any
   other external service accounts are created by the founder when necessary. The agent's duty is to
   keep the environment contract ready (`.env.example` plus a local `.env` with placeholders) so that
   pasted credentials work immediately, and to name required variables without ever reading, printing
   or receiving secret values.
4. **Telegram correction.** The feedback integration is a Telegram **bot**, not a channel. The
   configuration contract is unchanged: `TELEGRAM_BOT_TOKEN` plus `TELEGRAM_FEEDBACK_CHAT_ID` (the
   founder's chat with the bot, or a group the bot can post to).
5. **The founder performs final testing.** Pushing to GitHub and deploying to Cloudflare are part of
   the normal flow; the agent presents the exact deployment action before executing it, and after
   deployment the founder tests it himself. Agents never claim production verification on his behalf.
6. **Standing chat-communication protocol.** Agents summarize reviews, plans, stage blockers and
   required founder actions in chat, in plain English, instead of expecting the founder to read
   repository documents. The historical root audits (`*_AUDIT.md`, `ARCHITECTURAL_RISKS.md`,
   `RECOMMENDED_CHANGES.md`, `FINAL_ARCHITECTURE_ASSESSMENT.md`) describe the pre-implementation
   Phase 0 state; they are history, not current blockers, and are superseded by
   `docs/PROJECT-STATUS.md`.

Consequences and limits:

- Nothing here authorizes production deployment, payments, production secrets or real customer data.
  A deployment is still presented in advance and executed only as part of the approved flow.
- ADR-041 Wave 5 evidence remains required before any staging load test, public launch or scale
  claim; per this mode it does not block approved local code work.
- The Supabase MCP `project_ref` correction to THE SCENES (`okdzuqgzgnmmbtjxdaci`) remains a
  prerequisite for any tool-based hosted action.

Durable record: `AGENTS.md`, `docs/PROJECT-STATUS.md`, `.env.example`, `docs/CLOUDFLARE-DEPLOYMENT.md`.

## ADR-047 — Monetization model: plan ladder, buyer-paid fees and multi-currency

Status: Accepted (19 November 2026). Supersedes ADR-030. ADR-029, ADR-031 and ADR-034 remain in force.

The founder retired the ADR-030 ladder ($19/$39 at 7%/3%) and approved a new commercial model on
19 November 2026. This ADR records that model. It does not authorize payment-provider selection,
checkout, payouts, publication of a live offer or any hosted change; ADR-034 and SEC-076 still apply.

### 1. Plan ladder

| Plan    | Monthly price | Platform fee on creator sales |
| ------- | ------------- | ----------------------------- |
| Free    | $0            | **10%**                       |
| Creator | **$29**       | **5%**                        |
| Studio  | **$99**       | **2%**                        |

Prices are denominated in USD. The names `Pro` and `Pro Plus` are retired. Studio is a
high-volume-creator tier, not an organization or team tier; organization tenancy remains Phase 10
(ADR-028).

Break-even points, for the record: Free → Creator at **$580** of monthly creator sales; Creator →
Studio at **$2,333**; Free → Studio at **$1,238**.

### 2. Transaction fees are borne by the buyer

The platform does not absorb any transaction fee, and the creator is not charged one. The buyer pays a
processing fee at checkout that fully covers the payment provider's collection cost.

The fee is calculated so that the provider's deduction is exactly covered:

```
F = P × r ÷ (1 − r)
Buyer pays = P + F
Provider deducts = r × (P + F) = F
Platform receives exactly P
```

`F` is rounded **up** to the currency's minor unit. At the verified Paystack Ghana rate of 1.95%, a
$100 listed price produces a $1.99 fee and a $101.99 buyer total.

The same rule applies when a creator buys a platform subscription: the creator is the buyer there.

The processing fee is a **pass-through**, never platform revenue and never part of GMV.

Where a jurisdiction prohibits separate card surcharges, the fee must be included in the displayed
price rather than added at checkout. The buyer still bears it economically.

### 3. Currency

- **USD is the base currency** for the plan catalogue, accounting and reporting.
- **Creators choose the currency** in which they price their own products.
- **Buyers see their local currency**, auto-detected from country, with a manual override.
- The **price of record is authoritative**; local prices are derived estimates.
- If the detected currency cannot be charged by the provider, the buyer is charged in the
  price-of-record currency and is told so before payment.
- Every order stores: price-of-record amount and currency, charge amount and currency, processing
  fee, FX rate, FX source and FX timestamp. No stored charge is ever recomputed from a later rate.
- Local display prices round up to a currency-appropriate increment; the upward rounding is the FX
  buffer and the platform does not absorb FX loss.
- Country detection must never be used to infer tax residency.

The fixed GH₵300 / GH₵620 pairs are withdrawn.

### 4. Media and hosting

ADR-029 is unchanged. All plans use external video, file and live-session links. No native hosting,
native file storage or native live streaming is included in any plan.

### 5. Payouts

ADR-031 is unchanged: instant withdrawal is 1% plus a flat fee, with the provider transfer fee passed
to the creator. The flat component is expressed per payout currency (GH₵1 for cedi payouts) and must
be defined for each supported currency before Phase 7.

Recommended operating settings, still subject to founder confirmation: weekly automatic batch as the
free default, Mobile Money as the default rail, GH₵50 standard and GH₵100 instant minimums, and a
7-day availability hold.

### 6. Financial ledger

The platform must record money in an append-only, double-entry ledger with integer minor units:

- no updates or deletes; corrections are reversing entries;
- unique `(provider, provider_event_id)` for idempotency;
- fee rate, fee amount, FX rate and FX timestamp snapshotted per order;
- balances derived from the ledger, never stored mutably;
- a dedicated `2150 Buyer-paid processing fee` pass-through account that must always net to zero;
- daily reconciliation against the provider balance.

### 7. Margin standard

`Price = Total variable cost ÷ (1 − target gross margin)`. Provider, infrastructure and contribution
margins are reported separately. A bare "70%" without a named base is not an acceptable claim. This
supersedes the formula in `docs/PRICING-MONETIZATION.md` line 320.

### 8. Rejected

- The "automated course compiler" is not a feature and is not a pricing justification.
- Unlimited native video hosting is rejected on verified African delivery cost ($0.06/GB).
- Storage allowances inside base plans are rejected under ADR-029.

### Consequences

- Every tier keeps its full stated commission; the platform carries no collection cost.
- Creator cost rises roughly 55–65% against the retired ladder. This is deliberate and must be
  reflected in positioning rather than presented as a like-for-like price.
- Free at 10% remains cheaper than Skool Hobby ($9 + 10%) at every sales level.
- Below $400/month of sales, Skool Hobby is cheaper than Creator; the Free tier is the answer to that
  segment and must remain genuinely usable.
- The multi-currency model removes the 34–35% USD/cedi divergence but adds FX rounding, per-currency
  price storage and provider currency limits.
- Holding creator funds between T+1 collection and weekly payout remains a liability and a possible
  regulatory question requiring legal confirmation.

### Out of scope

No provider, account, key, webhook, checkout, payout, refund, tax registration, hosted migration,
deployment or live price publication is authorized. Implementation begins in Phase 7 under a
separate approved plan.

### Evidence

Provider figures fetched 18 November 2026 from paystack.com/gh/pricing, supabase.com/pricing,
resend.com/pricing, developers.cloudflare.com/r2/pricing, upstash.com/pricing/redis,
bunny.net/pricing, skool.com/pricing and circle.so/pricing. USD/GHS 11.778354 from
exchangerate-api.com, updated 18 November 2026 00:02 UTC.

Detail and open items: `docs/MONETIZATION-MODEL-SPEC.md`.

## ADR-048 — Feedback uses a direct WhatsApp chat

Status: **Superseded by ADR-049 (26 November 2026).** Accepted (26 November 2026). Superseded ADR-046
item 4 (Telegram bot). The rest of ADR-046 remains in force.

The founder could not create the Telegram bot, and wants feedback routed to his own WhatsApp direct
message: African-first, zero friction and no provider account. The Telegram feedback backend is
therefore replaced.

### Decision

1. The user-facing channel is the standard `https://wa.me/<number>?text=<encoded>` deep link. Mobile
   opens the WhatsApp app; desktop opens WhatsApp Web or the WhatsApp download page.
2. `FEEDBACK_PROVIDER=whatsapp` selects the channel and `WHATSAPP_FEEDBACK_NUMBER` carries the
   founder's full international number. The number is a public feedback contact, not a secret.
3. The server keeps a replaceable `FeedbackProvider` adapter. WhatsApp has no free server-to-person
   API, so the adapter returns a `handoff` receipt with the prepared link. It never claims delivery;
   nothing is delivered until the sender presses Send inside WhatsApp.
4. The pre-filled text is plain text and includes the category, page route, absolute page URL, an ISO
   timestamp and a request reference. The browser path also adds the signed-in sender's name/email
   because the sender reviews and sends it themselves. The server path continues to exclude email.
5. A selected-but-incomplete WhatsApp configuration reports `misconfigured` and fails closed with the
   existing `UNAVAILABLE` contract. The retired `telegram` value is also misconfigured; it is never
   silently downgraded to the memory preview.
6. Out of scope: paid Business Solution Providers (Twilio, MessageBird and similar), WhatsApp
   Business templates, webhooks and message analytics. They may be proposed later only with a measured
   business need, cost and privacy decision.

### Consequences

- Feedback costs nothing per message and needs no key, token, webhook or account.
- Delivery is a sender action, not a fire-and-forget server call. The UI states this plainly.
- Personal WhatsApp numbers are exposed when chosen as the destination; a dedicated feedback number
  is recommended if privacy matters.
- Rate limiting still applies to the in-app submit; a direct link uses the sender's own WhatsApp
  account.

Durable record: `.env.example`, `docs/WHATSAPP-FEEDBACK-SETUP.md`, `docs/INTEGRATIONS.md`,
`docs/CLOUDFLARE-DEPLOYMENT.md`, `AGENTS.md`.

## ADR-049 — Feedback creates a GitHub Issue in a private repository

Status: Accepted (26 November 2026). Supersedes ADR-048 (WhatsApp direct chat) and the earlier Telegram
direction. The rest of ADR-046 remains in force. **Superseded by ADR-054 (8 December 2026): feedback now
files a page in a private Notion database; the GitHub adapter is removed.**

The WhatsApp handoff made the founder the transport: nothing became a trackable record until he opened
the chat, and there was no shared status, label or history. Feedback needs a real queue that the founder
already knows how to run, without adding a database, an owner dashboard or a paid form service.

### Decision

1. **GitHub Issues is the management interface.** Every valid submission becomes one Issue in a private
   repository (`thescenes-feedback`). The founder triages, labels, assigns and closes Issues in GitHub.
   There is no feedback database, no Supabase table and no separate owner dashboard.
2. **One server-side path.** The existing TanStack Start server function (running on the existing
   Cloudflare Worker, Nitro `cloudflare-module` preset) calls the official GitHub REST API with the
   runtime `fetch`. No new Worker, no `octokit` dependency and no duplicate infrastructure.
3. **Credentials stay server-side.** `GITHUB_FEEDBACK_TOKEN` is a fine-grained token limited to the
   feedback repository with Issues read/write. It is read from the merged runtime environment
   (`process.env` overlaid by Cloudflare bindings), never exposed to the browser, never logged and never
   written into an Issue. `GITHUB_FEEDBACK_REPO` names the repository as `owner/name`.
4. **Capture is minimal.** Category, subject, description, platform area, the current internal route, a
   coarse role (signed-in member or guest), a pseudonymous user reference and an ISO timestamp. No email,
   password, card data or browser storage. The UI states what is sent and warns against sensitive data.
5. **Categories and labels.** General feedback, Bug report, Feature request, Complaint, Payment problem,
   Course problem, Marketplace problem, Events problem, Community problem. Each maps to one label
   (`general-feedback`, `bug`, `feature-request`, `complaint`, `payment`, `course`, `marketplace`,
   `events`, `community`) and one title prefix, for example `[BUG] Course enrollment problem`.
6. **Honest delivery.** A submission is reported delivered only after GitHub answers HTTP 201 with an
   Issue number. GitHub failures (401, 403, 404, 410, 429, 5xx, timeout, network) map to the existing
   safe `UNAVAILABLE` contract; the note stays in the form and can be retried.
7. **Duplicate-safe retry.** The browser generates one `submissionId` per composed note and reuses it on
   retry. The server embeds a hidden `<!-- thescenes-submission:<id> -->` marker in the Issue body and
   checks recent Issues for that marker before creating, so a retry after a lost response reuses the
   existing Issue instead of creating a second one.
8. **Abuse controls.** The existing `feedback` rate-limit policy (fail-closed) applies, the payload is
   zod-validated and bounded, the internal route must be a same-origin path, and a hidden honeypot field
   rejects obvious bots.
9. **Out of scope:** paid form/automation services, a feedback database, a GitHub App, webhooks, public
   Issues, and exposing repository or issue-management detail to users.

### Consequences

- The founder manages feedback with a tool he already uses; labels and search replace a bespoke inbox.
- Delivery now depends on GitHub availability and the token's scope; failures are visible as an honest
  retry instead of a fake success.
- A misconfigured GitHub channel is reported `misconfigured` and fails closed; it never silently falls
  back to the memory preview.
- The repository should be **private** and the token **fine-grained** with the smallest scope that can
  open Issues.

Durable record: `.env.example`, `docs/GITHUB-FEEDBACK-SETUP.md`, `docs/INTEGRATIONS.md`,
`docs/CLOUDFLARE-DEPLOYMENT.md`, `AGENTS.md`, `src/server/feedback/github-issues.server.ts`.

## ADR-050 — Implement consented Web Push behind a separate dispatcher

Status: Accepted for code/local implementation only (7 December 2026). This records the user's request
to continue implementation in this task. It does not authorize hosted schema changes, provider/account
configuration, generation or installation of real key material, delivery to a real browser, deployment,
production changes or customer data. **The hosted schema application was later authorized separately by
ADR-051; every other limit in this ADR remains in force.**

### Decision

1. **Keep the notification feed authoritative.** Existing in-app notifications are persisted as before.
   Push is an optional reminder and never contains notification titles, bodies, course or community
   details, or other protected content.
2. **Require explicit browser consent and category preferences.** Request browser permission only from
   the Settings action. Subscription registration and revocation use authenticated caller-bound RPCs;
   the endpoint and encryption keys are stored encrypted in the private schema, while the endpoint hash
   is used for ownership and deduplication. Subscription detail is not returned to the browser after
   registration.
3. **Isolate scheduled delivery.** A separate Cloudflare Worker claims a bounded batch through a fixed
   service-role RPC allowlist. Its HTTP route returns 404; the service-role key belongs only in that
   Worker's secret store. The worker is disabled by default and refuses partial configuration. App and
   dispatcher runtime values are configured separately; the app does not need the VAPID signing key.
4. **Bound and explain delivery.** Provider acceptance is not device display or user reading. The system
   records delivery acceptance and notification-open events separately; opening a push does not mark
   the in-app notification read. Retries are bounded, 404/410 subscriptions are revoked, requests have
   timeouts, and delivery cleanup is bounded.
5. **Keep the migration additive.** The new migration is authored for code/local verification only.
   It is not applied to a hosted database in this task. Live activation requires a separate decision
   covering hosted migration, VAPID/encryption keys, isolated worker secrets and deployment.

### Verification evidence

- `@block65/webcrypto-web-push` 2.0.0 uses Web Crypto for Web Push; a temporary local workerd proof
  exercised request construction, VAPID authorization, encrypted payload headers and bounded ciphertext.
- Primary references: [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/),
  [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291.html), [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292.html),
  and the [library source](https://github.com/block65/webcrypto-web-push).
- Redacted run record: `docs/evidence/phase-4/2026-12-07-p4-s6-workerd/summary.md`.

Durable record: `.env.example`, `docs/PHASE-4-PLAN.md`, `docs/INTEGRATIONS.md`,
`docs/NOTIFICATIONS.md`, `docs/CLOUDFLARE-DEPLOYMENT.md`, `docs/SECURITY-RULES.md`,
`docs/PHASES.md`, `docs/PROJECT-STATUS.md`, `wrangler.push-dispatcher.jsonc`.

## ADR-051 — P4-S6 Web Push schema applied to THE SCENES; delivery remains disabled

Status: Accepted (7 December 2026)

The founder explicitly instructed the agent to check the approved database, apply the pending
migrations and push the work to GitHub. This is the separate approval ADR-050 required for the hosted
schema, limited to the additive `20261207170000_phase4_0029_web_push.sql` migration on THE SCENES
(`okdzuqgzgnmmbtjxdaci`). It is not approval for runtime delivery.

### Authorized action performed

1. Applied `phase4_0029_web_push` to `okdzuqgzgnmmbtjxdaci` through the Supabase MCP. Hosted migration
   history records version `20261207174552`.
2. Verified three private tables (`push_subscriptions`, `push_delivery_jobs`, `push_delivery_attempts`)
   with RLS enabled, no grants to `anon`, `authenticated` or `service_role`, and access only through the
   reviewed RPCs.
3. Verified the four authenticated RPCs, the five service-role worker RPCs and the
   `notifications_enqueue_push` trigger. A rolled-back transaction confirmed that an enabled
   `push_learning` preference enqueues exactly one job and leaves no data behind.

### Not authorized and not performed

- no VAPID or encryption key was generated, installed, read or stored;
- no Cloudflare secret, dispatcher deployment or application deployment;
- no real browser subscription, provider request, push message or customer data;
- no change to `PUSH_DELIVERY_ENABLED`; the committed dispatcher value remains `false`;
- no P4-S7, payment, launch or scale action.

### Consequences

The in-app notification centre remains the source of truth; push stays optional and disabled. Runtime
activation remains a separate review covering real keys, isolated dispatcher secrets, a real
subscription, deployment and founder verification. The hosted schema is additive and can be left in
place while delivery is off; removing it would require a separately reviewed forward migration.

Durable record: `docs/PROJECT-STATUS.md`, `docs/evidence/phase-4/2026-12-07-p4-s6-hosted/summary.md`,
`docs/NOTIFICATIONS.md`, `docs/CLOUDFLARE-DEPLOYMENT.md`, `docs/INTEGRATIONS.md`, `docs/PHASES.md`,
`docs/PHASE-4-PLAN.md`, `docs/SECURITY-RULES.md`, `AGENTS.md`.

## ADR-052 — MVP 0030 public community creators applied to THE SCENES

Status: Accepted (8 December 2026)

The founder instructed the agent to apply the pending migrations to the approved database. This covers
the additive `20261207180000_mvp_0030_public_community_creators.sql` migration on THE SCENES
(`okdzuqgzgnmmbtjxdaci`), which was still pending after the Web Push application in ADR-051.

### Authorized action performed

1. Applied `mvp_0030_public_community_creators` through the Supabase MCP. Hosted migration history
   records version `20261208084645`, bringing the project to 30 entries (0001–0030).
2. Verified that `public.get_public_community_creators(uuid[])` is `security definer` with
   `search_path = ''` and is executable by `anon` and `authenticated` only.
3. Verified as role `anon` inside a rolled-back transaction that a `published` + `listed` community
   returns exactly one public creator row and `unlisted` communities return none.
4. Confirmed no table was created or altered and no existing grant was widened.

### Not authorized and not performed

- no seed row, fictional community, real customer record or profile change;
- no deployment, provider request, payment, launch or scale action;
- no P4-S7 work.

### Consequences

Public community pages can show the creator byline from the database instead of the profile catalogue.
The function exposes only the six public profile fields and enforces community visibility, so a
signed-out visitor cannot resolve an unlisted community's creator. The repository still tolerates a
missing function (`PGRST202`), which keeps a rolling deploy safe.

The security advisors now list this function under `anon_security_definer_function_executable`, the same
class as `community_public_events`. That is accepted rather than suppressed: the definer rights are
required to read the owner profile, and the visibility filter plus the six-field projection is the
control that makes anonymous execution safe.

Durable record: `docs/PROJECT-STATUS.md`,
`docs/evidence/mvp/2026-12-08-mvp-0030-community-creators-hosted/summary.md`.

## ADR-053 — Public catalogue outage: private member-count read made non-fatal

Status: Accepted (8 December 2026)

The founder reported that the live product was "not functioning well". Investigation found that
**every public page** on `thescenes.app` rendered the degraded notice _"Some content couldn't load —
We couldn't reach the catalogue."_ while account, learning and notification reads succeeded.

### Root cause

Commit `f910a32` ("Make each community a creator storefront and require branding to publish") changed
`CatalogRepository.findVisibleCatalog` to read `public.community_memberships` directly and derive a
per-community member count. `community_memberships` is private by design: it grants nothing to `anon`
(its only SELECT policy exposes a signed-in user's own rows). A signed-out visitor therefore received
Postgres error `42501 permission denied for table community_memberships`. The repository threw on that
error, so the single failing secondary query aborted the entire catalogue read. The server handler
(`src/features/shared/safe-handler.ts`) converted the throw into a generic degraded source, which is
why only "the catalogue" disappeared and the real cause was invisible in the UI.

Reproduced read-only against the live project with the publishable key: the exact failure was
`[community_memberships] error=42501:permission denied for table community_memberships`, while all
other catalogue reads returned without error.

### Fix

1. `CatalogRepository.findVisibleCatalog` now obtains member counts from a `SECURITY DEFINER`
   projection, `public.get_public_community_member_counts(uuid[])`, that returns only an active-member
   **count** per community the caller may already view — never who joined. The base table is no longer
   read by public code.
2. The member-count lookup is treated as **secondary**: a missing function (`PGRST202`, e.g. a rolling
   deploy running before the additive SQL lands) or any other error degrades to no counts and logs one
   `catalog_member_counts_unavailable` warning instead of failing the whole catalogue.
3. A nullable `about_body` was hardened (`?? undefined`) so a null value could no longer fail contract
   validation.

### Migration

`supabase/migrations/20261208120000_mvp_0031_public_community_member_counts.sql` adds the count
function, `revoke all ... from public`, and `grant execute` to `anon` and `authenticated`. It creates
no table, alters no policy and widens no existing grant. This migration is **applied** to
`okdzuqgzgnmmbtjxdaci` (recorded as `20261208111744_mvp_0031_public_community_member_counts`). After
application the function exists as `SECURITY DEFINER` with `search_path = ''`, executable by `anon`
and `authenticated`; a direct call for the published, listed community (`anas`) returns a count. The
function appears in the pre-existing `anon_security_definer_function_executable` advisor warning
alongside `get_public_community_creators` and `community_public_events` — the reviewed, aggregate-only
projection pattern (ADR-052), not a new risk category; the `mvp_0030` precedent records the same
`service_role` non-grant.

### Consequences

The catalogue can no longer be taken down by a failure in a non-essential count. Public member counts
return once the additive migration is applied. The code change is safe to deploy independently of the
migration, which is the property that ends the live outage immediately.

Durable record: `docs/PROJECT-STATUS.md`,
`docs/evidence/mvp/2026-12-08-catalog-outage-fix/summary.md`.

## ADR-054 — Feedback files a page in a private Notion database (command center)

Status: Accepted (8 December 2026). Supersedes ADR-049 (GitHub Issue). The rest of ADR-046 remains in
force. This records a scope change the founder explicitly requested: feedback must use a single private
Notion workspace as its command center, and the GitHub adapter is removed, not kept in parallel.

### Context

ADR-049 filed each submission as a GitHub Issue. That gave a trackable queue, but GitHub Issues is a
developer tool: triage, categories, priority and a pipeline board were either missing or improvised with
labels. The founder asked for one private Notion command center — a master database with typed
properties, saved views, triage templates and a dashboard — wired into the existing server-side
submission flow, with GitHub removed entirely.

### Decision

1. **Notion is the only feedback command center.** Every valid submission becomes one page in the private
   master **Feedback** database of the "THE SCENES — FEEDBACK COMMAND CENTER" workspace. There is no
   feedback table, no Supabase feedback table, no GitHub channel and no separate owner dashboard. The
   `github` provider and `src/server/feedback/github-issues.server.ts` are deleted.
2. **One server-side path.** The existing TanStack Start server function on the existing Cloudflare
   Worker calls the official Notion REST API with the runtime `fetch`. No new Worker, no Notion SDK
   dependency, no direct browser-to-Notion call.
3. **Credentials stay server-side.** `NOTION_API_KEY` (an internal integration token) and
   `NOTION_DATABASE_ID` are read from the merged runtime environment and never exposed to the browser,
   logged or written into a page. The database must be shared with the integration. Optional
   `NOTION_DATA_SOURCE_ID`, `NOTION_API_BASE` and `NOTION_API_VERSION` exist; the API version defaults
   to `2026-12-01`.
4. **Database shape.** Properties: Feedback (title), Feedback ID (unique id, prefix `TS-FB`),
   Description, Category (Bug/Feature/UI-UX/General/Payments/Security/Other), Status
   (New/Reviewing/Accepted/Planned/In Progress/Completed/Declined/Duplicate), Priority
   (Critical/High/Medium/Low), Source, Submitted by, Email, User ID, Page URL, Submitted at, Last
   reviewed, GitHub Issue, Resolution, Internal Notes, Attachments, Duplicate of, Acknowledged, Updated
   at. The app's nine submission categories map onto the seven Notion `Category` options; the original
   label is preserved in Internal Notes.
5. **Views, templates, dashboard.** Thirteen saved views (All Feedback, Inbox, Under Review, Bug Reports,
   Feature Requests, UI/UX, Payments, Critical Issues, High Priority, Development Pipeline board,
   Completed, Declined & Duplicates, Recently Updated) live on the single master database. Five templates
   (Bug Report, Feature Request, UI/UX, Payment Issue, General) add triage scaffolding without replacing
   the original submission. A Dashboard child page uses native linked views and charts for counts,
   category/status breakdowns and recent/critical/awaiting/completed shortlists; it is empty until real
   submissions exist, with no fabricated data.
6. **Minimal capture.** Category, subject, description, platform area, the internal route, a coarse role
   (member or guest), an optional reply email **only when the person types one** (the account email is
   never read automatically), a pseudonymous user reference and an ISO timestamp.
7. **Honest delivery and duplicate-safe retry.** Success is reported only after Notion confirms a page id.
   A stable `submissionId` marker is written into Internal Notes and queried before each create attempt,
   so a lost response or the adapter's own bounded retries never duplicate a page. Transient failures
   (network, 429, 5xx) retry a small bounded number of times; permanent failures (400/401/403/404) fail
   closed with the existing `UNAVAILABLE` contract and the note stays in the form.
8. **Abuse controls.** The existing fail-closed `feedback` rate-limit policy, Zod validation with size
   limits, the same-origin route rule and the hidden honeypot all remain.
9. **Out of scope:** a Notion SDK dependency, browser access to Notion, public database sharing, a paid
   form/automation service, and any fabricated seed rows.

### Consequences

- The founder triages in a tool designed for it: typed properties, board pipeline, saved views and
  templates. GitHub is no longer a dependency.
- Delivery depends on Notion availability and the integration's access; failures are an honest retry,
  never a fake success. A misconfigured Notion channel reports `misconfigured` and fails closed.
- The database should be **private** and shared only with the internal integration.
- Live submission still requires the founder to create the integration, share the database and set the
  two server-only values (see `docs/NOTION_FEEDBACK_SETUP.md`).

Workspace (provisioned 8 December 2026):

- Command center: https://app.notion.com/p/43078319323c81c9a505ec990c28423d
- Master database: https://app.notion.com/p/43078319323c81a0b736fc0dbe7bbf8e (data source `43078319-323c-81dc-b4d8-000b9600a641`)
- Dashboard: https://app.notion.com/p/43078319323c810b8538e67834034b02

Durable record: `.env.example`, `docs/NOTION_FEEDBACK_SETUP.md`, `docs/NOTION_FEEDBACK_ARCHITECTURE.md`,
`docs/NOTION_FEEDBACK_OPERATIONS.md`, `docs/INTEGRATIONS.md`, `docs/CLOUDFLARE-DEPLOYMENT.md`,
`AGENTS.md`, `src/server/feedback/notion.server.ts`.
