# Notion feedback — architecture (ADR-054)

## Purpose

Feedback is an internal operational signal for the founder, not a durable product database, not an
authorization surface, and never shown to other users. A submission is validated, rate-limited, and
filed as one page in a **private Notion database**. Notion is the only feedback command center. There
is no feedback table, no Supabase feedback table, no GitHub channel and no separate owner dashboard.

This supersedes the GitHub Issues channel in ADR-049. The GitHub adapter
(`src/server/feedback/github-issues.server.ts`) is removed.

## Boundary

```
Browser form (/help)
   │  POST via TanStack server function  (server-only, same origin)
   ▼
submitFeedback()  ── rate limit ── Zod validation ── route sanitize
   │
   ▼
FeedbackProvider (memory | notion)
   │
   ├── MemoryFeedbackProvider  → bounded in-process inbox (local preview / tests)
   └── NotionFeedbackProvider  → official Notion REST API over fetch
                                   │
                                   ▼
                            Notion master Feedback database (private)
```

- The browser never calls Notion and never learns the database id or token.
- There is exactly one server-side path: the existing Cloudflare Worker running the TanStack server
  function. No new Worker, no Notion SDK dependency, no duplicate infrastructure.
- The `memory` provider is a deterministic local preview. In a hosted deployment it is reported
  `disabled` so an operator never mistakes it for delivery.

## Files

| File                                              | Role                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| `src/features/feedback/contracts.ts`              | Categories, Notion category mapping, provider kinds, delivery types. |
| `src/features/feedback/schemas.ts`                | Zod validation, size limits, optional reply email, honeypot.         |
| `src/features/feedback/feedback.functions.ts`     | `sendFeedback` and `getFeedbackProviderStatus` server functions.     |
| `src/features/feedback/feedback-form.tsx`         | The form and honest success/preview/failure copy.                    |
| `src/server/feedback/feedback-config.server.ts`   | Reads `FEEDBACK_PROVIDER` and the Notion variables; fail-closed.     |
| `src/server/feedback/feedback-provider.server.ts` | `FeedbackProvider` interface, message type, memory provider.         |
| `src/server/feedback/notion.server.ts`            | The Notion adapter: property mapping, dedupe, retries, errors.       |
| `src/server/feedback/feedback.service.server.ts`  | Orchestration: rate limit, validation, provider selection, logging.  |
| `src/server/feedback/sanitize-route.server.ts`    | Reduces the route to a same-origin pathname.                         |
| `src/server/integrations/health.server.ts`        | Reports feedback state by name; lists missing variable names only.   |

## Capture model

The adapter sends only this minimized field set:

| Field              | Source                              | Notes                                          |
| ------------------ | ----------------------------------- | ---------------------------------------------- |
| category           | form                                | mapped onto the Notion `Category` select       |
| subject            | form                                | page title                                     |
| text               | form                                | page `Description`                             |
| area               | form (optional)                     | platform area label, written to Internal Notes |
| route              | form route, sanitized               | pathname only; query and fragment dropped      |
| email              | form (optional, user-typed)         | **never** read from the account automatically  |
| pseudonymousUserId | verified principal (signed-in only) | not an authorization claim                     |
| role               | member or guest                     | coarse                                         |
| occurredAt         | server clock                        | ISO timestamp                                  |
| requestId          | generated per request               | correlation id in Internal Notes               |
| submissionId       | client, stable across retries       | dedupe marker in Internal Notes                |

Deliberately excluded: cookies, tokens, request headers, account email, browser storage, protected
content, and anything the person did not type.

## Property mapping

The app collects nine categories; Notion exposes seven `Category` options. The original app category
label is preserved in **Internal Notes** so nothing is lost when two source categories collapse.

| App category    | Notion `Category` |
| --------------- | ----------------- |
| general         | General           |
| bug             | Bug               |
| feature-request | Feature           |
| complaint       | General           |
| payment         | Payments          |
| course          | General           |
| marketplace     | General           |
| events          | General           |
| community       | General           |

`Security` and `UI-UX` are available for manual triage; the public form has no dedicated channel for
them, so an operator re-categorises when warranted.

### Database properties (single master database)

| Property       | Type        | Notes                                                                   |
| -------------- | ----------- | ----------------------------------------------------------------------- |
| Feedback       | Title       | the submission subject                                                  |
| Feedback ID    | Unique ID   | prefix `TS-FB`                                                          |
| Description    | Rich text   | the submission message                                                  |
| Category       | Select      | Bug/Feature/UI-UX/General/Payments/Security/Other                       |
| Status         | Status      | New/Reviewing/Accepted/Planned/In Progress/Completed/Declined/Duplicate |
| Priority       | Select      | Critical/High/Medium/Low                                                |
| Source         | Select      | `In-app form` for automatic submissions                                 |
| Submitted by   | Rich text   | `Signed-in member` or `Guest`                                           |
| Email          | Email       | optional, user-typed only; null when absent                             |
| User ID        | Rich text   | pseudonymous id, signed-in only                                         |
| Page URL       | URL         | absolute URL built from the approved origin + route                     |
| Submitted at   | Date        | ISO timestamp                                                           |
| Last reviewed  | Date        | set by the founder during triage                                        |
| GitHub Issue   | URL         | optional manual cross-reference (legacy field)                          |
| Resolution     | Rich text   | founder's resolution note                                               |
| Internal Notes | Rich text   | route/area/category/role/request + dedupe marker                        |
| Attachments    | Files       | optional manual attachments                                             |
| Duplicate of   | URL         | link to the canonical page when marked Duplicate                        |
| Acknowledged   | Checkbox    | founder acknowledgement                                                 |
| Updated at     | Last edited | automatic                                                               |

Notion adds `Status` as a `status` property (grouped to_do / in_progress / complete). The board view
groups by `Status`.

### Views (one master database, no duplicates)

All Feedback · Inbox · Under Review · Bug Reports · Feature Requests · UI/UX · Payments · Critical
Issues · High Priority · Development Pipeline (board by Status) · Completed · Declined & Duplicates ·
Recently Updated.

### Templates

Bug Report · Feature Request · UI/UX · Payment Issue · General. Each is a Notion database template that
appends triage scaffolding (checklists) and does **not** overwrite the original submission text.

### Dashboard

A child page of the command center built from native linked views and charts:

- counts (total submissions; by category; by status),
- recent submissions,
- critical issues,
- awaiting triage,
- recently completed,
- links to the three design docs.

It is empty until real submissions exist — no fabricated rows or placeholder numbers.

## Notion API specifics

- `Notion-Version` defaults to `2026-12-01`.
- The database/data-source split (2025-09-03+) is handled explicitly: the adapter resolves the data
  source id from `GET /v1/databases/{database_id}` once, then creates pages with
  `parent: { type: "data_source_id", data_source_id }`.
- Duplicate check: `POST /v1/data_sources/{id}/query` filtered on `Internal Notes` rich text
  `contains` the marker.
- Create: `POST /v1/pages`.
- `email` and `url` properties accept `null` for absent values.

## Dedupe

Notion has no idempotency header, so the adapter writes a stable marker
`[TS-SUB:<submissionId>]` into **Internal Notes** and queries for it **before every create attempt**
(including each internal retry). If a page already exists it is reused and its id returned. A lost
response, a double submit, or the adapter's own retries therefore never create a second page.

## Retry and error classification

- Retryable: network/timeout, `429` (honours `Retry-After`), `5xx`. Bounded to 3 attempts with
  exponential backoff capped at 2 s.
- Non-retryable: `400`/`validation_error`, `401`, `403`, `404`, `409`. Surfaced immediately.
- Every failure maps to a classified `FeedbackProviderError` cause (`configuration`, `network`,
  `rejected`, `rate-limited`, `unavailable`) for logs only. The public contract stays the single honest
  `UNAVAILABLE` "keep your note and try again" message.
- The token, response bodies and status codes are never surfaced to the browser.

## Configuration and fail-closed behavior

`FEEDBACK_PROVIDER` selects the provider:

- `memory` (default): local preview inbox; reported `disabled` in a hosted deployment.
- `notion`: requires `NOTION_API_KEY` (≥ 20 chars) and a valid `NOTION_DATABASE_ID`. Optional
  `NOTION_DATA_SOURCE_ID`, `NOTION_API_BASE`, `NOTION_API_VERSION`.
- Anything else (including retired `github`/`whatsapp`/`telegram`): reported `misconfigured` with the
  variable **name** — never a value — and submissions fail closed. There is no silent downgrade to
  memory.

## Health reporting

`inspectIntegrations()` reports the feedback integration by **name and state** only. Required variable
names: `FEEDBACK_PROVIDER`, `NOTION_API_KEY`, `NOTION_DATABASE_ID`. `ready` means a complete Notion
configuration; `misconfigured` lists missing variable names; `disabled` means memory-in-hosted or no
channel. No value, partial value or provider response is ever included.

## Known limitations

- Live end-to-end delivery cannot be exercised without the founder's integration token and a database
  shared with it; the unit suite covers the adapter with a mocked `fetch`.
- Notion's API rate limits apply to the integration; the adapter retries and surfaces an honest failure
  rather than silently queuing.
- The database is a single data source. If it is ever split, set `NOTION_DATA_SOURCE_ID` to the target.
- `GitHub Issue` remains as an optional manual cross-reference field only; no GitHub code path exists.
