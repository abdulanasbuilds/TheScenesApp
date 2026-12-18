import { describe, expect, test } from "bun:test";
import {
  buildSaleJournal,
  creatorShare,
  refundSale,
  resolveProcessorFee,
  runScheduledPayout,
  settleVerifiedSale,
  type OrderSnapshot,
  type PaymentsPorts,
} from "../../src/server/payments/payments-orchestrator";
import { sumSide } from "../../src/server/payments/ledger-core";

const ORDER: OrderSnapshot = Object.freeze({
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  buyerId: "33333333-3333-4333-8333-333333333333",
  reference: "scenes_ref_1",
  provider: "paystack",
  currency: "GHS",
  status: "pending",
  amountMinor: 50_000,
  baseMinor: 45_000,
  customerFeeMinor: 5_000,
  commissionMinor: 4_500,
  providerFeeMinor: null,
  settlementMethod: "managed",
  quoteKey: "q1",
  refundPolicyKind: "full_within_7d_no_consumption",
  paidAt: null,
  refundedMinor: 0,
  subaccountCode: null,
});

type Harness = {
  ports: PaymentsPorts;
  fulfilled: unknown[];
  journals: { journalId: string; workspaceId: string | null; balanced: boolean }[];
  runs: { windowKey: string; outcome: string; reason: string; actorKind: string }[];
  transfers: { reference: string; amountMinor: number }[];
  providerRefunds: { amountMinor: number }[];
  orderRefunds: { amountMinor: number }[];
  attempts: { payoutId: string; reference: string; settled: string | null }[];
};

function harness(
  options: {
    fulfilOk?: boolean;
    postOk?: boolean;
    postCode?: string;
    transferStatus?: "processing" | "paid" | "failed";
    transferThrows?: boolean;
    refundStatus?: "processed" | "pending" | "failed";
    claimOk?: boolean;
    attemptInFlight?: boolean;
  } = {},
): Harness {
  const state: Harness = {
    fulfilled: [],
    journals: [],
    runs: [],
    transfers: [],
    providerRefunds: [],
    orderRefunds: [],
    attempts: [],
    ports: undefined as unknown as PaymentsPorts,
  };

  state.ports = {
    orders: {
      async fulfill(input) {
        state.fulfilled.push(input);
        return options.fulfilOk === false
          ? { ok: false, code: "conflict" }
          : { ok: true, changed: true };
      },
      async refund(input) {
        state.orderRefunds.push({ amountMinor: input.refundMinor });
        return { ok: true };
      },
    },
    ledger: {
      async postJournal(journal, workspaceId) {
        state.journals.push({
          journalId: journal.journalId,
          workspaceId,
          balanced: sumSide(journal.entries, "debit") === sumSide(journal.entries, "credit"),
        });
        if (options.postOk === false) return { ok: false, code: options.postCode ?? "unavailable" };
        return { ok: true };
      },
    },
    providerFor: () => ({
      async refund(input) {
        state.providerRefunds.push({ amountMinor: input.amountMinor });
        return {
          status: options.refundStatus ?? "processed",
          providerReference: "rf_1",
        };
      },
      async payout(input) {
        state.transfers.push({ reference: input.reference, amountMinor: input.amountMinor });
        if (options.transferThrows) throw new Error("network down");
        return { providerReference: "tr_1", status: options.transferStatus ?? "paid" };
      },
      async transferStatus() {
        return { providerReference: "tr_1", status: "paid" as const };
      },
    }),
    payouts: {
      async openAttempts() {
        return [];
      },
      async openAttempt(input) {
        if (options.attemptInFlight) return { ok: false, code: "payout_in_flight" };
        const payoutId = `payout-${state.attempts.length + 1}`;
        state.attempts.push({ payoutId, reference: input.reference, settled: null });
        return { ok: true, payoutId };
      },
      async settleAttempt(input) {
        const attempt = state.attempts.find((entry) => entry.payoutId === input.payoutId);
        if (attempt) attempt.settled = input.status;
        return { ok: true };
      },
      async recordRun(input) {
        state.runs.push({
          windowKey: input.windowKey,
          outcome: input.outcome,
          reason: input.reason,
          actorKind: input.actorKind,
        });
        return options.claimOk === false ? { ok: false, code: "conflict" } : { ok: true };
      },
      async createRestriction() {
        return { ok: true };
      },
    },
  };

  return state;
}

const PAID: Parameters<typeof settleVerifiedSale>[2] = {
  status: "paid",
  amountMinor: 50_000,
  currency: "GHS",
  providerReference: "ps_ref_1",
};

describe("settling a verified sale", () => {
  test("records the order and posts exactly one balanced journal", async () => {
    const h = harness();
    const result = await settleVerifiedSale(h.ports, ORDER, PAID);

    expect(result.ok).toBe(true);
    expect(result.code).toBe("settled");
    expect(h.fulfilled).toHaveLength(1);
    expect(h.journals).toHaveLength(1);
    expect(h.journals[0]!.balanced).toBe(true);
    expect(h.journals[0]!.workspaceId).toBe(ORDER.workspaceId);
    expect(result.creatorCreditedMinor).toBe(creatorShare(ORDER, 0));
  });

  test("a redelivered payment settles nothing twice", async () => {
    const h = harness();
    await settleVerifiedSale(h.ports, ORDER, PAID);
    const again = await settleVerifiedSale(h.ports, { ...ORDER, status: "paid" }, PAID);

    expect(again.ok).toBe(true);
    expect(again.code).toBe("already_settled");
    expect(h.journals).toHaveLength(1);
    expect(h.fulfilled).toHaveLength(1);
  });

  test("an amount mismatch stops before anything is written", async () => {
    const h = harness();
    const result = await settleVerifiedSale(h.ports, ORDER, { ...PAID, amountMinor: 40_000 });

    expect(result.ok).toBe(false);
    expect(result.code).toBe("amount_mismatch");
    expect(h.fulfilled).toHaveLength(0);
    expect(h.journals).toHaveLength(0);
  });

  test("an unpaid provider answer stops before anything is written", async () => {
    const h = harness();
    const result = await settleVerifiedSale(h.ports, ORDER, { ...PAID, status: "pending" });

    expect(result.ok).toBe(false);
    expect(result.code).toBe("not_paid");
    expect(h.journals).toHaveLength(0);
  });

  test("a fulfilment failure does not post a journal", async () => {
    const h = harness({ fulfilOk: false });
    const result = await settleVerifiedSale(h.ports, ORDER, PAID);

    expect(result.ok).toBe(false);
    expect(result.code).toBe("fulfilment_failed");
    expect(h.journals).toHaveLength(0);
  });

  test("a refused journal is reported as needing reconciliation, not as success", async () => {
    const h = harness({ postOk: false, postCode: "unbalanced" });
    const result = await settleVerifiedSale(h.ports, ORDER, PAID);

    expect(result.ok).toBe(false);
    expect(result.code).toBe("ledger_pending");
    expect(result.detail).toContain("unbalanced");
  });

  test("a duplicate journal is not a failure: the sale was already booked", async () => {
    const h = harness({ postOk: false, postCode: "duplicate_journal" });
    const result = await settleVerifiedSale(h.ports, ORDER, PAID);

    expect(result.ok).toBe(true);
    expect(result.code).toBe("settled");
  });

  test("a direct split credits no creator payable", async () => {
    const h = harness();
    const order: OrderSnapshot = { ...ORDER, settlementMethod: "direct_split" };
    const result = await settleVerifiedSale(h.ports, order, PAID);

    expect(result.ok).toBe(true);
    expect(result.creatorCreditedMinor).toBe(0);
    expect(h.journals[0]!.workspaceId).toBeNull();
  });

  test("the processor fee recorded on the order is what the books use", () => {
    expect(resolveProcessorFee({ ...ORDER, providerFeeMinor: 950 })).toBe(950);
    expect(resolveProcessorFee({ ...ORDER, providerFeeMinor: null })).toBe(0);
    // A fee at or above the sale is nonsense and is treated as unknown rather than unbalancing the books.
    expect(resolveProcessorFee({ ...ORDER, providerFeeMinor: 50_000 })).toBe(0);
    expect(creatorShare(ORDER, 0)).toBe(50_000 - 0 - 4_500 - 5_000);
  });

  test("the journal balances at every fee level", () => {
    for (const fee of [0, 1, 950, 4_999]) {
      const journal = buildSaleJournal(ORDER, fee);
      expect(sumSide(journal.entries, "debit")).toBe(sumSide(journal.entries, "credit"));
    }
  });
});

describe("refunding a sale", () => {
  const paidOrder: OrderSnapshot = {
    ...ORDER,
    status: "paid",
    paidAt: "2027-01-04T10:00:00.000Z",
  };
  const request = {
    amountMinor: 10_000,
    reason: "Buyer changed their mind",
    consumed: false,
    startsAt: null,
    openDisputes: 0,
    refundedMinor: 0,
  };

  test("an allowed refund is sent once, booked once and recorded", async () => {
    const h = harness();
    const result = await refundSale(h.ports, paidOrder, request, new Date("2027-01-05T10:00:00Z"));

    expect(result.ok).toBe(true);
    expect(result.code).toBe("refunded");
    expect(h.providerRefunds).toHaveLength(1);
    expect(h.providerRefunds[0]!.amountMinor).toBe(10_000);
    expect(h.journals).toHaveLength(1);
    expect(h.journals[0]!.balanced).toBe(true);
    expect(h.providerRefunds).toHaveLength(1);
  });

  test("a refund the policy refuses never reaches the processor", async () => {
    const h = harness();
    const result = await refundSale(
      h.ports,
      paidOrder,
      { ...request, consumed: true },
      new Date("2027-01-05T10:00:00Z"),
    );

    expect(result.ok).toBe(false);
    expect(result.code).toBe("refused");
    expect(h.providerRefunds).toHaveLength(0);
    expect(h.journals).toHaveLength(0);
  });

  test("a refund outside the window is refused", async () => {
    const h = harness();
    const result = await refundSale(h.ports, paidOrder, request, new Date("2027-03-01T10:00:00Z"));

    expect(result.ok).toBe(false);
    expect(result.code).toBe("refused");
  });

  test("a processor-pending refund is not booked until it settles", async () => {
    const h = harness({ refundStatus: "pending" });
    const result = await refundSale(h.ports, paidOrder, request, new Date("2027-01-05T10:00:00Z"));

    expect(result.code).toBe("processing");
    expect(h.journals).toHaveLength(0);
  });

  test("a processor failure leaves the books untouched", async () => {
    const h = harness({ refundStatus: "failed" });
    const result = await refundSale(h.ports, paidOrder, request, new Date("2027-01-05T10:00:00Z"));

    expect(result.ok).toBe(false);
    expect(result.code).toBe("provider_rejected");
    expect(h.journals).toHaveLength(0);
  });

  test("an unpaid order cannot be refunded", async () => {
    const h = harness();
    const result = await refundSale(
      h.ports,
      { ...paidOrder, status: "pending" },
      request,
      new Date("2027-01-05T10:00:00Z"),
    );

    expect(result.code).toBe("refused");
    expect(h.providerRefunds).toHaveLength(0);
  });
});

describe("scheduled payouts", () => {
  const baseInput = {
    workspaceId: ORDER.workspaceId,
    requestedBy: ORDER.buyerId,
    provider: "paystack" as const,
    currency: "GHS" as const,
    schedule: {
      id: "44444444-4444-4444-8444-444444444444",
      cadence: "daily" as const,
      weekday: null,
      dayOfMonth: null,
      platformMinimumMinor: 5_000,
      providerMinimumMinor: 1_000,
      withdrawalFeeBps: 100,
      withdrawalFeeFlatMinor: 100,
      requiresAdminApproval: false,
      maxAttempts: 3,
      active: true,
      lastRunAt: null,
    },
    destination: {
      id: "55555555-5555-4555-8555-555555555555",
      type: "mobile_money" as const,
      name: "Ama Mensah",
      accountNumber: "0244000000",
      bankCode: "MTN",
      currency: "GHS",
      verified: true,
    },
    availableMinor: 100_000,
    reservedMinor: 0,
    restrictions: [] as readonly { scope: string; reason: string }[],
    now: new Date("2027-01-04T09:00:00Z"),
  };

  test("a due payout sends the fee-adjusted amount and claims its window", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(result.outcome).toBe("paid");
    // 1 % of 100 000 = 1 000, plus 100 flat.
    expect(result.feeMinor).toBe(1_100);
    expect(result.amountMinor).toBe(98_900);
    expect(h.transfers).toHaveLength(1);
    expect(h.transfers[0]!.amountMinor).toBe(98_900);
    expect(result.windowKey).toBe("daily:2027-01-04");
    // The money is parked before the transfer and settled after it, in that order.
    expect(h.journals.map((entry) => entry.journalId)).toEqual([
      "payout:payout-1:reserved",
      "payout:payout-1",
    ]);
    expect(h.journals.every((entry) => entry.balanced)).toBe(true);
  });

  test("a repeated tick for the same window sends nothing more and leaves no attempt", async () => {
    const h = harness({ claimOk: false });
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(result.outcome).toBe("skipped");
    expect(h.transfers).toHaveLength(0);
    // The window is claimed before the attempt is written, so a refused claim cannot strand an attempt.
    expect(h.attempts).toHaveLength(0);
    expect(h.journals).toHaveLength(0);
  });

  test("a creator request uses its own UUID window and actor attribution", async () => {
    const h = harness();
    const requestWindow = "manual:3f2a6f36-4a3e-4b8f-8a57-9d2f1c6b0a11";
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      now: new Date("2027-01-04T10:00:00Z"),
      windowKeyOverride: requestWindow,
    });

    expect(result.outcome).toBe("paid");
    expect(result.windowKey).toBe(requestWindow);
    expect(h.runs[0]).toMatchObject({
      windowKey: requestWindow,
      reason: "creator-request",
      actorKind: "creator",
    });
    expect(h.transfers).toHaveLength(1);
  });

  test("rejects a manual window without a UUID idempotency key", async () => {
    const h = harness();

    await expect(
      runScheduledPayout(h.ports, { ...baseInput, windowKeyOverride: "manual:today" }),
    ).rejects.toThrow("unique UUID-based idempotency key");
    expect(h.transfers).toHaveLength(0);
  });

  test("the larger of the two minimums applies", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      availableMinor: 4_000,
      schedule: { ...baseInput.schedule, platformMinimumMinor: 5_000 },
    });

    expect(result.outcome).toBe("skipped");
    expect(result.detail).toContain("5000");
    expect(h.transfers).toHaveLength(0);
  });

  test("an unverified destination blocks the payout before any network call", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      destination: { ...baseInput.destination, verified: false },
    });

    expect(result.outcome).toBe("blocked");
    expect(h.transfers).toHaveLength(0);
  });

  test("a restriction blocks the payout and is written down", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      restrictions: [{ scope: "payouts", reason: "chargeback_review" }],
    });

    expect(result.outcome).toBe("blocked");
    expect(h.transfers).toHaveLength(0);
    expect(h.runs[0]!.outcome).toBe("blocked");
  });

  test("an approval-gated payout waits and sends nothing", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      schedule: { ...baseInput.schedule, requiresAdminApproval: true },
    });

    expect(result.outcome).toBe("needs_approval");
    expect(h.transfers).toHaveLength(0);
  });

  test("money already reserved by an open payout is not sent again", async () => {
    const h = harness();
    const result = await runScheduledPayout(h.ports, {
      ...baseInput,
      reservedMinor: 96_000,
    });

    expect(result.outcome).toBe("skipped");
    expect(h.transfers).toHaveLength(0);
  });

  test("an unknown transfer outcome is not retried with a fresh reference", async () => {
    const h = harness({ transferThrows: true });
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(result.outcome).toBe("blocked");
    expect(h.transfers).toHaveLength(1);
    expect(h.runs.at(-1)!.reason).toBe("transfer_outcome_unknown");
  });

  test("a rejected transfer returns the reservation instead of losing it", async () => {
    const h = harness({ transferStatus: "failed" });
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(result.outcome).toBe("blocked");
    expect(result.amountMinor).toBe(0);
    expect(h.journals.map((entry) => entry.journalId)).toEqual([
      "payout:payout-1:reserved",
      "payout:payout-1:rejected",
    ]);
    expect(h.journals.every((entry) => entry.balanced)).toBe(true);
    expect(result.detail).toContain("available to withdraw again");
  });

  test("the attempt is written down before the transfer, and settled after it", async () => {
    const h = harness();
    await runScheduledPayout(h.ports, baseInput);

    expect(h.attempts).toHaveLength(1);
    expect(h.attempts[0]!.settled).toBe("paid");
  });

  test("an interrupted transfer leaves its attempt open instead of forgotten", async () => {
    const h = harness({ transferThrows: true });
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(h.attempts).toHaveLength(1);
    // Open on purpose: the next run must ask the processor what happened, not send again.
    expect(h.attempts[0]!.settled).toBeNull();
    expect(result.payoutId).toBe("payout-1");
  });

  test("a withdrawal already in flight stops a second one before any network call", async () => {
    const h = harness({ attemptInFlight: true });
    const result = await runScheduledPayout(h.ports, baseInput);

    expect(result.outcome).toBe("blocked");
    expect(h.transfers).toHaveLength(0);
  });
});
