# P4-S4 evidence — Notion feedback command center (ADR-054)

**Status:** code-complete and unit-verified in the worktree; the Notion workspace is provisioned; **live
submission is awaiting credentials** (the founder's internal integration token and the database shared
with it). The committed default stays `FEEDBACK_PROVIDER=memory`.

**Date:** 8 December 2026
**Supersedes:** `2026-11-28-p4-s4-github-issues` (the GitHub channel is removed).

## What changed

- Removed `src/server/feedback/github-issues.server.ts` and the `github` provider/branch and its env
  contract.
- Added `src/server/feedback/notion.server.ts`: an adapter over the official Notion REST API
  (`fetch`) with property mapping, `submissionId` dedupe, bounded retries, error classification and
  honest delivery.
- Updated `feedback-config.server.ts` (`notion` branch, fail-closed `misconfigured`), the provider
  interface (`memory | notion`), `feedback.service.server.ts` (`providerFor`), `health.server.ts`
  (Notion variables), the contracts (category mapping + optional email), the Zod schema (optional
  email), and the form (optional email field, honest copy).
- Replaced `e2e/feedback-github.spec.ts` with `e2e/feedback-form.spec.ts`.
- Rewrote `tests/unit/p4-s4-feedback.test.ts` for the Notion adapter/config/service.
- Rewrote the feedback docs: `docs/NOTION_FEEDBACK_SETUP.md`, `docs/NOTION_FEEDBACK_ARCHITECTURE.md`,
  `docs/NOTION_FEEDBACK_OPERATIONS.md`; deleted `docs/GITHUB-FEEDBACK-SETUP.md`; updated
  `docs/INTEGRATIONS.md`, `docs/CLOUDFLARE-DEPLOYMENT.md`, `docs/DECISIONS.md` (ADR-054),
  `docs/PROJECT-STATUS.md`, `docs/AGENT-CONTEXT.md`, `docs/TOOLING.md`, `docs/PHASES.md`,
  `docs/PRODUCT-REQUIREMENTS.md`, `AGENTS.md`, `README.md`, `.env.example`, `wrangler.jsonc`.

## Provisioned workspace (private, founder's account)

- Command center: https://app.notion.com/p/43078319323c81c9a505ec990c28423d
- Master database: https://app.notion.com/p/43078319323c81a0b736fc0dbe7bbf8e
- Data source: `43078319-323c-81dc-b4d8-000b9600a641`
- Dashboard: https://app.notion.com/p/43078319323c810b8538e67834034b02
- 20 properties, 13 saved views, 5 templates, 1 dashboard page. Intentionally empty (no fabricated
  rows).

## Verification

| Check                  | Command                                      | Result                               |
| ---------------------- | -------------------------------------------- | ------------------------------------ |
| Types (app + scripts)  | `bun run typecheck`                          | pass                                 |
| Lint                   | `bun run lint`                               | pass                                 |
| Feedback unit tests    | `bun test tests/unit/p4-s4-feedback.test.ts` | 30 pass                              |
| Full unit suite        | `bun run test:unit`                          | 419 pass / 0 fail                    |
| Workspace provisioning | Notion MCP fetch                             | database + views + templates present |

Live submission (form → Notion page) is **not** verified: it needs `NOTION_API_KEY`, a shared database,
and `FEEDBACK_PROVIDER=notion` on the deployment. The adapter's contract is covered by unit tests with a
mocked `fetch`.

## Security

- The token is server-only; never logged, returned, or written into a page. A test asserts the token is
  absent from the created page payload and only present as the `Authorization` header.
- The account email is never captured automatically; a reply address is included only when the person
  types one.
- External integrations health reports the state and missing variable **names** only.

## Not done here

- No deployment, no Worker secret set, no real submission. `wrangler.jsonc` still commits
  `FEEDBACK_PROVIDER=memory`.
- No fabricated feedback rows were created to "populate" the workspace.
