# Notion feedback — setup runbook (ADR-054)

Feedback from the in-app form on `/help` is filed as a page in a private **Notion** database. Notion is
the founder's single feedback command center: there is no feedback table, no Supabase feedback table,
no GitHub channel and no separate owner dashboard. This runbook connects the deployed application to
the provisioned workspace.

> The workspace is already provisioned (8 December 2026). You only need to connect the application to
> it. If you ever need to rebuild it, the architecture doc describes the shape.

## What already exists

| Thing              | Where                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| Command center     | https://app.notion.com/p/43078319323c81c9a505ec990c28423d                                       |
| Master database    | https://app.notion.com/p/43078319323c81a0b736fc0dbe7bbf8e                                       |
| Data source id     | `43078319-323c-81dc-b4d8-000b9600a641`                                                          |
| Dashboard page     | https://app.notion.com/p/43078319323c810b8538e67834034b02                                       |

The database has all 20 properties, 13 saved views, 5 templates and a dashboard. It is intentionally
empty until real submissions arrive.

## Step 1 — create an internal integration

1. Open https://www.notion.so/profile/integrations and choose **New integration**.
2. Type: **Internal**. Name it something recognisable, e.g. `The Scenes feedback`.
3. Select the workspace that holds the database.
4. Under **Capabilities**, enable **Read content**, **Insert content** and **Update content** for
   pages/databases. (Delete is not required.)
5. Copy the **Internal Integration Secret** (it starts with `ntn_` or `secret_`). This is
   `NOTION_API_KEY`. Never paste it into chat, an issue, a doc or source control.

## Step 2 — share the database with the integration

An internal integration only sees content explicitly shared with it.

1. Open the **THE SCENES — FEEDBACK COMMAND CENTER** page.
2. Top-right `•••` → **Connections** → **Connect to** → choose the integration from Step 1.
3. Confirm. Sharing the parent page also shares the inline **Feedback** database and the Dashboard.
   (Alternatively share the **Feedback** database directly.)

## Step 3 — set the environment

The application reads these **server-side only**. Never prefix them with `VITE_` and never commit them.

Local development (gitignored `.env`):

```dotenv
FEEDBACK_PROVIDER=notion
NOTION_API_KEY=ntn_...                          # Step 1 secret
NOTION_DATABASE_ID=43078319-323c-81a0-b736-fc0dbe7bbf8e
# optional
# NOTION_DATA_SOURCE_ID=43078319-323c-81dc-b4d8-000b9600a641
# NOTION_API_VERSION=2026-12-01
```

Production (Cloudflare Worker):

```bash
# secret — persists across deploys, never committed
wrangler secret put NOTION_API_KEY
# non-secret values are committed in wrangler.jsonc (do not set them only in the dashboard):
#   "FEEDBACK_PROVIDER": "notion"
#   "NOTION_DATABASE_ID": "43078319-323c-81a0-b736-fc0dbe7bbf8e"
```

Dashboard-only variables are **replaced** by the committed `vars` block on every GitHub-triggered
deploy, so a `FEEDBACK_PROVIDER=notion` set only in the dashboard silently reverts to `memory` the
next time a commit is pushed. The secret is different: `wrangler secret put` stores it on the Worker
and every later deploy keeps it.

`NOTION_DATABASE_ID` is the **database** id in the database URL (the 32-character hex before `?`),
not the data-source id. The adapter resolves the data source from it automatically; only pin
`NOTION_DATA_SOURCE_ID` if a database ever has more than one data source.

## Step 4 — turn the channel on

The channel is on when `wrangler.jsonc` has `FEEDBACK_PROVIDER: "notion"` (committed) and the Worker
holds the `NOTION_API_KEY` secret. Both are required: the vars give the adapter its destination, the
secret gives it access. `memory` is the local-preview provider and is reported `disabled` in a hosted
deployment, so it must never be the production value.

To turn delivery off without removing the integration, set `"FEEDBACK_PROVIDER": "memory"` in
`wrangler.jsonc`, commit and redeploy. To revoke access, delete the secret
(`wrangler secret delete NOTION_API_KEY`).

## Step 5 — verify

1. **Settings → Account → Connected services** should report **Feedback delivery: Ready** (source
   `notion`). A missing value reports `misconfigured` and lists the variable **names** only — never a
   value.
2. Submit one founder-controlled test message from `/help`. It should appear as a new page in the
   **Feedback** database with `Status = New`, a `TS-FB-…` Feedback ID, and the category mapped onto the
   Notion `Category` select.
3. Confirm the success UI is the real delivered state, not the "local preview" badge.
4. Open the page: **Internal Notes** carries the route, area, app category, role, request id and the
   duplicate marker. The original message is in **Description**.

## Troubleshooting

| Symptom                                            | Likely cause / fix                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| `misconfigured`, missing `NOTION_API_KEY`          | Secret not set on the Worker, or set on the wrong environment.                   |
| `misconfigured`, missing `NOTION_DATABASE_ID`      | Wrong id, or a data-source id pasted instead of the database id.                 |
| Health `Ready` but submissions fail `UNAVAILABLE`  | Database not shared with the integration (Step 2), or capabilities not enabled. |
| `401/403` in logs (`cause: rejected`)              | Token revoked/invalid, or the integration lacks access to the database.          |
| `404` (`cause: configuration`)                     | `NOTION_DATABASE_ID` points at a page the integration cannot see.                |
| `400 validation_error` (`cause: configuration`)    | The database schema drifted from the expected property names/options.            |

The adapter retries network failures, `429` and `5xx` a small bounded number of times. It never retries
`400/401/403/404`. A failed submission returns the safe `UNAVAILABLE` message and the note stays in the
form for a retry; the same `submissionId` is reused, so a retry cannot create a duplicate page.

## Rollback

Set `"FEEDBACK_PROVIDER": "memory"` in `wrangler.jsonc` (or in the dashboard) and redeploy. The form
then captures into the local preview inbox and is reported `disabled`; nothing is sent to Notion. The
Notion database is untouched.

## Security notes

- The token is read from the runtime environment only. It is never returned to the browser, logged,
  or written into a page.
- The browser never talks to Notion and never learns the database id.
- The database should remain **private** and connected only to the integration.
- The form warns users not to include passwords, recovery links, payment details or private personal
  information. The adapter captures only the fields listed in the architecture doc.