# P4-S6 hosted Web Push schema application

**Date:** 7 December 2026 (Atlantic/Reykjavik)
**Scope:** founder-authorized hosted schema application under ADR-051. No key, deployment, real
subscription, push message, provider call or customer data was used.

## Target

- Project: THE SCENES (`okdzuqgzgnmmbtjxdaci`)
- Migration: `phase4_0029_web_push`
- Hosted migration version: `20261207174552`

## Result

The migration applied successfully. Verification against the hosted catalog confirmed:

- `private.push_subscriptions`, `private.push_delivery_jobs` and `private.push_delivery_attempts`
  exist with RLS enabled;
- the three tables have no grants for `anon`, `authenticated` or `service_role`; only the migration
  owner retains table privileges;
- `register_push_subscription`, `revoke_my_push_subscription`, `get_my_push_subscription_status` and
  `record_push_notification_opened` are executable by `authenticated`, not `anon`;
- the five `push_worker_*` functions are executable by `service_role` only;
- the `notifications_enqueue_push` trigger is enabled on `public.notifications`;
- a rolled-back transaction with `push_learning = true` created exactly one queued job for one
  notification and left no notification, preference, job or subscription row behind;
- the hosted project now records 29 migration-history entries (0001–0029), 31 public base tables all
  with RLS enabled, and 4 private base tables.

No VAPID or encryption key, Cloudflare secret, Worker deployment, real push subscription, provider
request, push message or customer data was created. `PUSH_DELIVERY_ENABLED` remains `false` in
`wrangler.push-dispatcher.jsonc`.

## Verification after the schema change

- `bun install --frozen-lockfile`: no changes;
- `bun run typecheck`: passed;
- `bun run test:unit`: **404 passed, 0 failed** across 33 files (1,085 assertions);
- `bun run build`: passed;
- `bun run verify:client-boundary`: passed;
- ESLint over every changed or untracked source file: clean.

Supabase advisors still report the pre-existing warnings (the public `community_public_events`
function, leaked-password protection disabled in Auth, multiple permissive policies and unindexed
foreign keys). No new advisor finding is attributed to this migration.

## Remaining activation gates

Live delivery still needs real VAPID/encryption keys, isolated dispatcher secrets, a real browser
subscription, a deployment and founder verification. This evidence does not prove provider delivery,
browser display, user consent or production compatibility.

## References

- ADR-050 and ADR-051 in `docs/DECISIONS.md`
- `docs/NOTIFICATIONS.md`
- `docs/CLOUDFLARE-DEPLOYMENT.md`
