# Notion feedback — operations runbook (ADR-054)

How to run the feedback command center day to day, recover from failures, and change it safely.

## Surfaces

- **Command center:** https://app.notion.com/p/43078319323c81c9a505ec990c28423d
- **Master database:** https://app.notion.com/p/43078319323c81a0b736fc0dbe7bbf8e
- **Dashboard:** https://app.notion.com/p/43078319323c810b8538e67834034b02

All rows live in the single master database; the views are saved filters over it. Never duplicate the
database to make a new view — add a view instead.

## Triage loop

Work the dashboard shortlists in this order.

1. **Awaiting triage** (`Status = New`). Read the submission, then:
   - set **Category** if it is wrong,
   - set **Priority** (see below),
   - set **Status** to `Reviewing`,
   - tick **Acknowledged** once you have read it,
   - set **Last reviewed** to today.
2. **Under Review** (`Status = Reviewing`). Decide and move to `Accepted`, `Planned`, `In Progress`,
   `Declined` or `Duplicate`. Record the reasoning in **Resolution** or **Internal Notes**.
3. **Critical issues** (`Priority = Critical`). These should be worked or explicitly scheduled the same
   day.
4. **Development Pipeline** (board by `Status`). Move accepted work across `Planned → In Progress →
   Completed`.
5. **Completed** and **Declined & Duplicates** are archives. Keep them; do not delete rows we may need
   for history.

### Priority guidance

| Priority | Use when                                                            |
| -------- | ------------------------------------------------------------------- |
| Critical | Blocks sign-in, learning, payment or data safety for many users.    |
| High     | Breaks a core flow for some users, or a repeated complaint.         |
| Medium   | Annoying but a workaround exists; a wanted improvement.             |
| Low      | Nice-to-have, cosmetic, or single-user edge case.                   |

### Status lifecycle

`New → Reviewing → (Accepted → Planned → In Progress → Completed) | Declined | Duplicate`

`Duplicate` pages should set **Duplicate of** to the canonical page URL and leave the canonical page
open.

## Templates

Use **New → (template)** on the database to add triage scaffolding:

- **Bug Report** — reproduction and root-cause checklist.
- **Feature Request** — problem statement and effort/roadmap evaluation.
- **UI/UX** — screen capture and accessibility review.
- **Payment Issue** — transaction/reference checklist.
- **General** — read, categorise, reply-if-email checklist.

Templates append content only. They do not overwrite the original submission (**Description**). If a
template ever appears to change the original text, stop and re-apply it to a fresh page rather than
editing the Description by hand.

## Special handling

- **Payment issues.** Record references in **Internal Notes/Resolution**. Never paste card numbers, full
  bank details, CVVs or full transaction payloads into Notion. The public form already warns against it.
- **Security reports.** Re-categorise to `Security`, raise priority, and avoid copying exploit details
  into publicly shared docs. Keep the row private.
- **Personal data.** The form asks users not to include private personal information. If a row contains
  something sensitive that slipped through, redact the `Description` and note why in `Internal Notes`
  rather than deleting the row outright.
- **Email replies.** An **Email** value is present only when the person typed one. Use it to reply; do
  not assume the account email is known.

## Delivery failures

If a user reports the form fails, or logs show `feedback_provider_failed`:

1. Check **Settings → Account → Connected services** → Feedback. `misconfigured` lists the missing
   variable **names**.
2. Check the Worker secret/vars: `FEEDBACK_PROVIDER=notion`, `NOTION_API_KEY`, `NOTION_DATABASE_ID`.
3. Confirm the database is still shared with the integration (Notion `•••` → Connections). Re-sharing
   fixes most `403`/`404` causes.
4. Confirm the schema still matches: property names and the `Category`/`Status`/`Priority` option
   names. A `400 validation_error` means drift.
5. The adapter retries network/`429`/`5xx` automatically. If it still fails, the user keeps the note and
   retries; the same `submissionId` prevents duplicates.

The adapter never silently drops a note: it either confirms a page or returns an honest failure.

## Rotating or revoking the token

1. In Notion, open the integration and regenerate/copy a new secret.
2. `wrangler secret put NOTION_API_KEY` with the new value (or update the local `.env`).
3. Redeploy and submit one test message; confirm it appears and health is `Ready`.
4. Revoke the old secret in Notion.

Rotating the token does not change the database, views or rows.

## Rebuilding the workspace (rare)

If the workspace must be rebuilt:

1. Recreate the parent page and an inline **Feedback** database with the properties in
   `docs/NOTION_FEEDBACK_ARCHITECTURE.md` (`Feedback ID` = Unique ID prefix `TS-FB`, `Status` with the
   eight options, `Category`/`Priority` selects, `Updated at` = Last edited time).
2. Recreate the 13 views and 5 templates (same doc lists them).
3. Rebuild the Dashboard page with linked views/charts.
4. Share the new database with the integration and update `NOTION_DATABASE_ID` (and
   `NOTION_DATA_SOURCE_ID` if needed).

Do not fabricate rows to "test" the rebuild in production; use one founder-controlled test message.

## Metrics to watch

On the dashboard, keep an eye on:

- total submissions (trend),
- new vs. completed over time (backlog growth),
- critical count (target 0),
- category mix (where complaints cluster),
- average time from `New` to a decision (set `Last reviewed`).

## Backup / export

Notion keeps page history and the database can be exported (CSV/Markdown) from the `•••` menu. Export
occasionally for an offline copy. Do not store exports containing personal data in the public repo.

## Verification checklist after any change

- [ ] Health reports Feedback `Ready` (or `disabled` with `memory`, never a fake `Ready`).
- [ ] One founder-controlled test submission creates exactly one page.
- [ ] Re-submitting the same `submissionId` does not create a second page.
- [ ] The original **Description** is unchanged after applying a template.
- [ ] Missing config fails closed (`misconfigured`, `UNAVAILABLE`) and the note stays in the form.
- [ ] No secret appears in the browser, logs, Notion pages or commits.