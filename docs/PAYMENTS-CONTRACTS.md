# Payments — shared contracts (settlement, ledger, capabilities)

**Status:** published contracts for the payments platform branch (`feat/payments-platform`).
**Scope:** everything below is local/fixture only. No provider account, key, migration or live
transaction is approved. See `docs/DECISIONS.md` (the ADR register wins over drafts) for the
decision record.

This document is the single reference other work (server services, database migrations, UI, docs and
tests) must build against. If implementation and this document disagree, the document is corrected in
the same change — the contracts are not allowed to drift silently.

---

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| **Processor** | Paystack or Flutterwave. Collects money and moves it out. |
| **Provider account** | The creator's own processor account: a Paystack `subaccount` or a Flutterwave `subaccount` (`RS_…`). |
| **Settlement method** | How creator money leaves the buyer's payment: `managed` or `direct_split`. **Exactly one per order.** |
| **Managed settlement** | All money lands in the platform's processor balance. The creator is credited a `creator_payable` and later withdrawn by the platform to their bank or MoMo destination. Default. |
| **Direct split** | The processor is instructed to route the creator share to the creator's provider account at charge time. The platform never holds it, so it must never create a `creator_payable`. |
| **Commission** | Platform fee: percent (basis points) + optional fixed amount, per plan and per product. |
| **Processing fee** | The processor's own charge. Disclosed to the buyer only where the product and the plan allow it, always grossed up so the platform is never out of pocket. |
| **Payout / withdrawal** | A transfer of `creator_payable` money to a bank account or mobile-money destination. |
| **Holding window** | Days after settlement during which creator earnings stay releasable only after refund/dispute exposure passes. |
| **Release** | The moment earnings become withdrawable. |
| **Reconciliation** | Proven comparison of ledger expectations against provider statements. |

Money is **always an integer in minor units** (`pesewas` for GHS, `kobo` for NGN, cents for USD/KES/ZAR).
Provider APIs differ: Paystack speaks subunits, Flutterwave speaks major units. Conversion happens only
inside the adapter (`minorToMajor` / `majorToMinor`); no service, repository, RPC, UI or report ever
holds a float amount.

---

## 2. Capability registry

`src/server/payments/payment-capabilities.ts` is the only source of truth for what a processor may be
asked to do. It is deliberately conservative: a capability is enabled only where the official provider
documentation states it for the rail the platform uses (Ghana, GHS).

Verified facts (recorded with `verifiedAt` and `sources` in the registry):

| Capability | Paystack (GH / GHS) | Flutterwave (GH / GHS) |
| --- | --- | --- |
| Card collection | yes | yes |
| Mobile-money collection | yes (MTN, Vodafone, AirtelTigo) | yes (MTN, AirtelTigo, Telecel) |
| Bank collection | yes | yes |
| USSD collection | yes | no |
| Bank transfer collection | yes | no |
| Direct split | yes (`subaccount` + `transaction_charge`) | yes (`subaccounts` `RS_…`, `split_type` percentage/flat) |
| Managed settlement | yes | yes |
| Instant refunds | yes | yes |
| Recurring billing (GHS) | **no** — documented for cards in other currencies / NG direct debit | **no** — standard payment plans are documented as card-only |
| Dispute API | partial (accept/decline within 16 h, 3 responses) | **no** — chargebacks are handled by provider support |
| Transfer status query | yes (`/transfer/verify/:reference`) | yes (`GET /v3/transfers/:id`) |
| Transfer recipient reuse | yes (recipient code) | yes (beneficiary) |
| Bank account resolution | yes | **no** for GHS — documented for Nigerian accounts/merchant IDs only |
| Bank of Ghana accounts payable | **no** — cannot receive transfers | not stated |
| Payout floor (`payoutMinimumMinor`) | 100 minor units (GHS 1.00) | 100 minor units (GHS 1.00) |

The payout floor mirrors the settlement schema's `provider_minimum_minor` default (100) so a schedule
cannot be saved below the ledger's own floor; it is a platform floor, not a separately verified provider
minimum.

`evaluateCapability()` returns either `{ ok: true, capability }` or
`{ ok: false, code, message }` with a machine code from
`unknown_provider | unsupported_currency | country_mismatch | no_capability | collects_unsupported |
channel_unsupported | direct_split_unsupported | managed_settlement_unsupported |
payout_rail_unsupported`. Product configuration is validated through this registry, so an unsupported
combination is rejected before a buyer ever reaches a payment page.

`evaluateRecurring()` returns `{ ok: false, code: "recurring_unsupported" }` for every rail today. GHS
subscriptions therefore ship as **installment plans over one-off charges** (see §7), not as provider
recurring billing. That is a limitation of the providers, not of the platform.

---

## 3. Settlement engine

`src/server/payments/settlement-engine.ts` is a pure function set. It has no database or network access
and it is the only place that decides who gets what.

```
planSettlement({ method, buyerTotalMinor, commission, processingFee, providerShare, settlementConfig })
  → { method, currency, buyerTotalMinor, processorFeeMinor, platformCommissionMinor,
       processingResidualMinor, creatorNetMinor, processorShareMinor, ledger }
```

Guarantees:

1. **One method per order.** A plan carries its method; `assertSettlementMethod` rejects an order whose
   stored method differs from the product's current method (a creator may not switch a live order).
2. **Arithmetic identity.** `buyerTotal = processorFee + processingFeeResidual + commission + creatorNet + tax`
   is asserted with integer arithmetic before a plan is returned.
3. **Direct split requires a verified provider account.** A plan with method `direct_split` and no
   verified subaccount code is rejected (`direct_split_missing_subaccount`,
   `direct_split_verified` is checked).
4. **Commission cannot exceed the sale.**
5. **Only one of `creatorNet` and `processorShareMinor` is non-zero**, so a sale can never credit both a
   payable and a split.

Minimum withdrawal is `max(platform minimum, provider minimum)`; the provider floor is the
`payoutMinimumMinor` value in the capability registry (100 minor units, matching the schema default),
never assumed. Withdrawal fees are computed by `computeWithdrawalFee` (percent + fixed, optional cap)
and `splitWithdrawal` splits a requested amount into `payout` + `fee`.

---

## 4. Chart of accounts and journals

`src/server/payments/ledger-core.ts` defines the account naming and journal rules;
`src/server/payments/ledger-postings.ts` decides which accounts each business event touches.

### 4.1 Account codes

```
<type>.<slug>.<ownerKind>[.<ownerId>]:<currency>
```

`type` ∈ `asset | liability | equity | revenue | expense | clearing`; `ownerKind` ∈
`platform | creator | customer | processor`; a `creator`/`customer` account requires the owning UUID.
Examples:

```
asset.processor_cash.paystack.processor:₵
liability.creator_payable.creator.3f2a…:₵
revenue.platform_commission.platform:₵
expense.processor_fee_expense.flutterwave.processor:₵
```

`parseLedgerAccountCode` round-trips strictly and rejects unknown names.

### 4.2 Accounts

| Account | Type | Meaning |
| --- | --- | --- |
| `processor_cash` | asset, processor | Money sitting in the platform's processor balance. |
| `creator_payable` | liability, creator | Money the platform owes the creator. Withdrawable after the holding window. |
| `creator_unsettled` | liability, creator | Earnings not yet released (holding window / dispute). |
| `creator_withdrawals_payable` | liability, creator | Withdrawals a processor has accepted but not confirmed. |
| `platform_commission` | revenue, platform | Commission income. |
| `platform_processing_revenue` | revenue, platform | Margin on a disclosed processing fee. |
| `platform_momo_bearer_fee` | revenue, platform | Mobile-money bearer charges passed to the platform. |
| `customer_sales_tax_payable` | liability, customer | Sales tax collected, not remitted. Zero until a jurisdiction is enabled. |
| `customer_refunds_payable` | liability, customer | Refunds owed but not yet delivered. |
| `customer_chargeback` | asset, customer | Amount under dispute. |
| `customer_unprocessed_payments` | liability, customer | Verified payments no order claims, held for the buyer. |
| `processor_fee_expense` | expense, processor | Processor charge on collections. |
| `processor_split_expense` | expense, processor | Creator share routed by a direct split. |

### 4.3 Journal invariants

* A journal has **at least two lines**, **one currency**, and `sum(debit) = sum(credit)` exactly.
* Every amount is a **positive integer** in minor units; the side decides the direction.
* Journals are **immutable** after posting. A mistake is corrected with a **reversal** (`reverseJournal`,
  journal id `…:reversal`) plus a new correct journal. Nothing is edited or deleted.
* A journal id is derived from the business event (`order:<id>`, `refund:<id>`, `payout:<id>`,
  `payout:<id>:reserved`, `payout:<id>:rejected`, `dispute:<id>`, `payment:<reference>`), so a
  duplicate webhook or retry cannot post the same event twice.
* `accountDeltas(journal)` returns normal-balance signed deltas, which is what tests and reports assert.

### 4.4 Posting rules

| Event | Debit | Credit |
| --- | --- | --- |
| Sale, managed | `processor_cash` `buyerTotal` | `creator_payable` `creatorNet`, `platform_commission`, `platform_processing_revenue`, `processor_fee_expense`, `customer_sales_tax_payable` |
| Sale, direct split | `processor_cash` `buyerTotal` | `processor_split_expense` `creatorShare`, `platform_commission`, `platform_processing_revenue`, `processor_fee_expense`, tax |
| Refund | `platform_commission` (proportional), `creator_payable` (managed only), `processor_fee_expense` (non-returned charge) | `processor_cash` `refund` |
| Withdrawal reserved (attempt opened) | `creator_payable` `payout + creator-borne fee` | `creator_withdrawals_payable` `payout + creator-borne fee` |
| Withdrawal paid, creator pays fee | `creator_withdrawals_payable` `payout + fee` | `processor_cash` `payout`, `platform_commission` `fee` |
| Withdrawal paid, platform pays fee | `creator_withdrawals_payable` `payout` | `processor_cash` `payout`; `processor_fee_expense` `fee` / `processor_cash` `fee` |
| Withdrawal failed or cancelled | `creator_withdrawals_payable` `payout + creator-borne fee` | `creator_payable` `payout + creator-borne fee` |
| Dispute opened | `customer_chargeback` | `creator_payable` (hold booked separately) |
| Dispute won | reverse of the dispute hold, no cash movement | |
| Unmatched payment | `processor_cash` `amount` | `customer_unprocessed_payments` `amount`, `processor_fee_expense` `fee` |

A direct-split sale **never** posts to `creator_payable`. That single rule is what removes duplicate
allocation risk (the platform cannot both route money and owe it).

---

## 5. Database contract

Additive migrations only. Existing `commerce_*` tables remain the customer-facing order of record; the
payments layer extends them instead of creating a second payment system.

New private tables (all `private.*`, reached through `security definer` RPCs):

| Table | Purpose | Key invariants |
| --- | --- | --- |
| `private.payment_ledger_accounts` | One row per account code. | `account_code` unique, currency fixed per account. |
| `private.payment_ledger_journals` | One row per posted journal. | Immutable except `collections_cleared_at`; unique on `(journal_id)`. |
| `private.payment_ledger_lines` | Debit/credit lines. | Immutable; `amount_minor > 0`; deferred trigger asserts balance and ≥2 lines. |
| `private.payment_settlement_configs` | Per product/workspace commission, method, fee disclosure. | `method` + `direct_split` requires a verified provider account. |
| `private.payment_provider_accounts` | Subaccount + KYC status per workspace. | Status `pending | verified | rejected`; only `verified` may be split to. |
| `private.payment_checkout_quotes` | Immutable price quote per checkout attempt. | Totals equal the plan output; expires. |
| `private.payment_refunds` | Requested/approved/processed refunds. | `amount <= paid - already refunded`. |
| `private.payment_disputes` | Provider disputes and their answers. | One row per provider dispute id. |
| `private.payment_payout_schedules` | daily / weekly / monthly / manual. | One active schedule per workspace and destination. |
| `private.payment_payout_runs` | One execution of a schedule. | Idempotent per `(schedule_id, window)`. |
| `private.payment_payouts_ledger` *(extends `commerce_payouts`)* | Transfer lifecycle. | State machine below. |
| `private.payment_subscriptions` | Installment/renewal plans. | One active plan per buyer+product. |
| `private.payment_reconciliations` | Provider-vs-ledger comparison runs. | Variance listed, never auto-adjusted. |
| `private.payment_ledger_restrictions` | Auto-restrictions on suspicious operations. | Reason, scope, expiry; cleared by an admin with an audit row. |

All money-moving RPCs are `security definer`, `set search_path = ''`, require `p_request_id uuid`, and
are granted to `service_role` only. Read RPCs are caller-bound (`auth.uid()`) and granted to
`authenticated`. Every mutation writes a `private.audit_events` row using vocabulary added to the
existing `audit_events_action_values` constraint.

Transfer lifecycle (enforced server-side and in `settlement-rules.ts`):

```
pending → processing → paid
pending → processing → failed → (retry) → processing
pending → cancelled
```

`paid`, `failed` and `cancelled` are terminal for that attempt; a retry creates a new attempt that keeps
the same payout id and an incremented `attempt` counter. An uncertain (`processing`) transfer is never
retried without a provider status query.

---

## 6. Server API contract (internal services)

The payments layer is server-only. Each service function is bounded by a Zod schema, and every amount in
the wire format is `z.number().int()` in **minor units** — never a decimal string, never a float.

| Service function | Input | Output |
| --- | --- | --- |
| `quoteCheckout` | product id, buyer id, optional provider | quote: line items, disclosed fee, totals, settlement method, expiry |
| `beginCheckout` | quote id, provider, channel | checkout session: authorization URL, reference |
| `verifyCheckout` | reference | order state after provider verification |
| `requestRefund` (service: `refundOrder`) | order id, amount, reason | refund with state |
| `requestCreatorPayout` | idempotency key | payout outcome |
| `payoutCreator` | workspace id, optional manual request + idempotency key | payout run outcome |
| `savePayoutDestination` / `savePayoutSchedule` | destination or cadence fields | saved views |
| `reconcile` | provider, window | reconciliation report with variances |
| `handlePaystackWebhook` / `handleFlutterwaveWebhook` | raw body + signature | `{ handled, duplicate }` |

New shapes are added to `src/features/commerce/commerce-wire.ts` beside `CommerceOrder` and
`CommercePayout` as Zod schemas. UUIDs stay strings. Existing schemas are extended additively; existing
field names are never renamed or repurposed.

---

## 7. Product rules

* **Disclosed fees.** A buyer pays the processing fee only where the product and the settlement plan
  permit it, and only grossed up: `F = ceil(P × r ÷ (10000 − r))`. The disclosure is shown before
  payment, never added afterwards.
* **Refund policy per product** (`PRODUCT_SETTLEMENT_DEFAULTS`), stored with each order, shown on the
  checkout page and included in the receipt.
* **Holding window** before earnings become withdrawable, per product.
* **Withdrawal minimums and fees.** `max(platform, provider)`; fee is percent + fixed, capped when the
  provider caps it.
* **Automatic verification.** A payment is fulfilled only after a provider verification matching
  reference, amount and currency (`verifyPaymentAgainstOrder`). A webhook alone never marks an order paid
  without the invoice check used by that flow.
* **Auto-restriction.** Repeated failed verifications, amount mismatches, or disputes above a threshold
  create a `payment_ledger_restrictions` row that blocks payouts for that workspace until an admin
  clears it.
* **Subscriptions.** GHS recurring billing is not offered by either provider as documented; plans run as
  installments of one-off charges, and the buyer can always cancel future installments.

---

## 8. Environment modes

`PAYMENTS_MODE` ∈ `fixture | test_keys | live`.

* `fixture` — deterministic local data, no network. Default, and the only mode this branch may run in.
* `test_keys` — provider sandbox keys; requires the founder to paste keys into an ignored env file.
* `live` — requires an explicit approval record; the platform refuses to start in `live` without it.

Missing configuration never silently falls back to fixtures inside a configured environment: it is
reported as `missing`/`misconfigured` by `readPaymentConfig` and the payment surface is disabled with an
explicit message.

---

## 9. What is blocked

* Provider sandbox/live keys, provider dashboards, subaccount creation, KYC flows.
* Applying migrations to any hosted database (no Docker/Supabase CLI on this machine).
* Any live payout, refund, dispute answer or subscription charge.
* Provider integration tests.

Everything above stays disabled behind `PAYMENTS_MODE` and is listed as blocked in the payments status
note (`docs/PROJECT-STATUS.md`).
