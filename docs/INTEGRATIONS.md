# The Scenes — Integration Boundaries

External services are implementation details behind internal adapters.

## Runtime configuration (ADR-045)

Deployment configuration is resolved at runtime from `process.env` overlaid by Cloudflare's
`globalThis.__env__` bindings, so changing a hosting variable does not require a rebuild. A connected
mode that is misconfigured fails closed with a variable-name-only notice; it never falls back to
fixtures. Settings → Account renders a read-only integration report by name and state (never values).
See `docs/CLOUDFLARE-DEPLOYMENT.md` for the variable contract, verification and rollback.

## Cloudflare

Use for hosting, edge delivery, security/perimeter controls, and domain/DNS where appropriate.

## Supabase

**Pre-production:** THE SCENES (`okdzuqgzgnmmbtjxdaci`) remains the approved pre-production project for
the Phase 3A learner proof and its fictional test catalogue. Do not place production customer data in
this project and do not promote it by changing a runtime mode.

**Production:** create a separate business-controlled Supabase project with fresh credentials and a
reviewed production region/plan. The production Worker accepts only `APP_RUNTIME=production` together
with `VITE_DATA_MODE=supabase-production`. It rejects fixture and pre-production modes and displays
a customer-facing preparation page until the production URL and publishable key are valid.

The production project must receive the reviewed migration chain, RLS/grants/function checks, Auth
configuration, backups and recovery rehearsal. **Do not run `supabase/seed.sql` against production**:
production must start with no demo creators, communities, courses, posts, events, ratings or activity.

Use Supabase for:

- authentication;
- PostgreSQL;
- realtime only when a specific approved feature requires it;
- relational backend;
- membership, course and learning/progress persistence.

Do not expose service-role credentials to the client. Use the HTTPS Data API and user-scoped SSR sessions.
Add direct SQL/Hyperdrive or an ORM only after measured need. A pre-production/free development plan is
not a production backup/recovery plan; production requires an approved region, backup target, RPO/RTO
and budget.

## Cloudflare R2

**Conditional / separately approved:** ADR-029 makes launch base plans external-link-only. Phase 4
revision 2 permits only a separately approved narrow platform-managed object after its exact access,
retention, cost and rollback contract is accepted. R2 is not launch creator hosting or a referral reward.

Possible approved uses are limited to system assets or exports. Creator course resources/files,
video/live media and storage rewards remain excluded.

Private objects require controlled access.

## Resend

**Planned Phase 4 provider; hosted account-email configuration approved on THE SCENES only.** ADR-042
approves P4-S1 code/local work; ADR-043 approves Supabase Auth URL configuration and Resend custom SMTP
on `okdzuqgzgnmmbtjxdaci` only. Use Resend first as Supabase Auth custom SMTP so Supabase remains
confirmation/recovery token authority. The application never handles raw SMTP or builds Auth links.

The Resend account, verified sending domain, scoped key and Supabase Auth SMTP values still need to be
created/applied by the founder; the agent does not create them or print them. Connected recovery is
verified by one founder-controlled inbox test. No other project, deployment or provider is authorized.
A direct application email adapter is added only when an approved event, idempotency and
delivery/retry contract exists.

Do not make client-side pages responsible for privileged mail sending. See
`docs/ACCOUNT-EMAIL-SETUP.md` for the configuration names, templates, verification and rollback.

## Redis-compatible service

**Code/local adapter implemented (P4-S2, ADR-044); provider account NOT approved.** Revision 2 proposes
Upstash Redis REST for pre-production because it is fetch-compatible with the Cloudflare/workerd
runtime.

- The agent may add a `RateLimiter` interface with a fetch-compatible Upstash REST adapter that is
  disabled and safe when configuration is missing.
- The in-memory limiter remains the fixture/local implementation; a configured integration never
  silently falls back to memory.
- Creating an Upstash account, setting credentials or pointing staging at a real Redis instance requires
  a separate explicit approval. Re-check current cost/security limits before that request.

Use for:

- rate limiting;
- short-lived counters/locks;
- carefully scoped cache.

Never treat it as durable source of truth.

## Notion feedback command center

**Code/local adapter implemented (P4-S4, ADR-049; migrated to Notion under ADR-054).** Feedback is an
internal operational signal for the founder, not a durable product database. A submission is
validated, rate-limited and filed as a page in a private Notion database (the master feedback database
of the "THE SCENES — FEEDBACK COMMAND CENTER" page) through the official Notion REST API. Notion is the
only feedback command center: triage, categorise, prioritise and close pages there. There is no
feedback database table, no Supabase feedback table and no separate owner dashboard.

The implementation ships a `memory` provider (local preview, reported `disabled` in a hosted
deployment) and a `notion` provider selected by `FEEDBACK_PROVIDER=notion`. Notion needs two
server-only variables plus optional overrides:

| Name                    | Kind     | Notes                                                                        |
| ----------------------- | -------- | ---------------------------------------------------------------------------- |
| `NOTION_API_KEY`        | Secret   | Internal integration token; the database must be shared with the integration  |
| `NOTION_DATABASE_ID`    | Variable | Master feedback database id (32-character id in the database URL)             |
| `NOTION_DATA_SOURCE_ID` | Variable | Optional; pin the data source when a database has more than one               |
| `NOTION_API_BASE`       | Variable | Optional; defaults to `https://api.notion.com`                                |
| `NOTION_API_VERSION`    | Variable | Optional; defaults to `2026-12-01`                                            |

The server reports the feedback channel `ready` only when all required values are present, and
`misconfigured` (fail-closed) when any is missing; it never silently falls back to the memory inbox.
The token value is never logged, returned to the browser or written into a page.

Each page carries a category, subject, description, platform area, the current internal route, a coarse
role (member or guest), an optional reply address (only when the person chooses to include one), a
pseudonymous user reference and an ISO timestamp. Source categories map onto the Notion `Category`
select; the original category label is preserved in `Internal Notes`.

A duplicate-safe retry reuses an existing page identified by a submission marker in its `Internal
Notes`, so a retry after a lost response — including the adapter's own bounded retries — does not create
a second page. Transient Notion failures (network, 429, 5xx) are retried a small, bounded number of
times. Setup: `docs/NOTION_FEEDBACK_SETUP.md`; architecture and runbook: `docs/NOTION_FEEDBACK_ARCHITECTURE.md`
and `docs/NOTION_FEEDBACK_OPERATIONS.md`.

## Bunny.net

Use for video delivery and selected interactive/live capabilities.

Keep provider-specific secrets server-side.

## Payments

**HOLD**

No payment processor is selected or implemented in the frontend-first stage.

When activated, define:

- Ghana payment model;
- international payment model;
- provider adapter;
- webhooks;
- idempotency;
- refunds;
- chargebacks;
- creator revenue/payout rules.

## Search

Start with database/full-text search.

Evaluate a dedicated search engine or AI-assisted semantic search only when the evidence justifies the extra complexity.

## PWA/Web Push

Use for installability and consented notifications.

- **P4-S5 (installability, offline shell, icons, safe runtime caching) is implemented as code/local work
  (ADR-044).** The manifest, owned icons, offline shell and a narrowly allowlisted service worker ship
  with the build; the worker is registered only in a production build and caches only versioned
  `/assets/*`, `/icons/*`, the manifest and the offline shell.
- **P4-S6 code/local implementation is authorized by ADR-050; its additive schema is applied to THE
  SCENES under ADR-051.** The local workerd compatibility proof passed. The browser flow, encrypted
  private subscription store, preference-gated queue and separate disabled-by-default dispatcher are
  implemented. No real VAPID or encryption key has been configured, no real subscription has been
  registered, and no Worker has been deployed. Live activation requires a separate approval for key
  configuration, isolated dispatcher secrets and deployment. Incomplete configuration fails closed;
  health reports configuration state without returning secret values.

Notification preferences and abuse controls are required.

## Research rule

Provider APIs change. Check current official documentation immediately before implementation and record important decisions in `docs/DECISIONS.md`.
