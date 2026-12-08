# The Scenes

The Scenes is an African-first, globally expandable platform for learning, teaching, community, discovery, and creator-led education.

## Start here

Read `AGENTS.md` before doing any work.

Then read:

- `docs/README.md`
- `docs/PROJECT-STATUS.md`
- `docs/PROJECT-CONTEXT.md`
- `docs/BUILD-CONTRACT.md`
- `docs/DESIGN-FIRST.md`
- `docs/PHASES.md`
- `docs/INTEGRATIONS.md`
- `docs/SECURITY-RULES.md`

## Current state

The connected production experience is live on `thescenes.app` against THE SCENES Supabase project
`okdzuqgzgnmmbtjxdaci`. The catalogue is real and starts empty of fictional users, communities and
courses. Phase 3A Wave 5 capacity/recovery evidence was deferred by the founder (ADR-041), and the
public launch proceeds without a scale or issue-free promise.

Phase 4 remains limited to its approved slices: P4-S1 (account email/recovery), P4-S2 (rate limiting),
P4-S3 (connected notifications), P4-S4 (feedback channel) and P4-S5 (PWA); P4-S6 (web push) and
P4-S7 (R2 objects) are not approved. Feedback delivery is disabled until the private Notion feedback
database and integration token are provisioned. See `docs/PROJECT-STATUS.md` for the current checkpoint.

## Core stack direction

- TanStack Start
- React
- TypeScript
- TanStack Router
- Tailwind CSS
- Radix/shadcn-style primitives

Provider choices are documented but deliberately gated by phase.

## Rule

Do not infer product requirements from Git history or generated artifacts. Use the canonical project documents.
