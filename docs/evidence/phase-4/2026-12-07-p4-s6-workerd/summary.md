# P4-S6 local workerd compatibility evidence

**Date:** 7 December 2026 (Atlantic/Reykjavik)

**Scope:** local code/runtime proof only under ADR-050. No hosted database, provider account, real key,
real subscription, customer data or deployment was used.

## Result

Passed a temporary local Wrangler/workerd request construction proof using
`@block65/webcrypto-web-push` 2.0.0 and ephemeral in-memory keypairs. Checks confirmed:

- the generated request used `POST`;
- VAPID authorization was present;
- encrypted Web Push content-encoding headers were present;
- ciphertext remained within the configured payload bound (4,096 bytes).

The request targeted a fake local endpoint and did not contact a push provider. This proves local
workerd/Web Crypto request generation only; it does not prove provider delivery, browser display, user
consent, database behavior or production compatibility.

The temporary worker and generated ephemeral key material were deleted after the proof. No secret,
subscription endpoint, user identifier or push payload was retained in this evidence record.

## References checked

- [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- [RFC 8291: Message Encryption for Web Push](https://www.rfc-editor.org/rfc/rfc8291.html)
- [RFC 8292: Voluntary Application Server Identification](https://www.rfc-editor.org/rfc/rfc8292.html)
- [`@block65/webcrypto-web-push` source](https://github.com/block65/webcrypto-web-push)

## Live activation boundary

At the time of this proof the additive migration `20261207170000_phase4_0029_web_push.sql` was
unapplied to any hosted database. `wrangler.push-dispatcher.jsonc` keeps delivery disabled.

**Later status (7 December 2026):** the founder separately authorized the hosted schema application
(ADR-051). The migration is now applied to THE SCENES as version `20261207174552`; runtime delivery
still requires separate approval for real VAPID and encryption keys, isolated dispatcher secrets, a
real browser subscription, and deployment. See
`docs/evidence/phase-4/2026-12-07-p4-s6-hosted/summary.md`.
