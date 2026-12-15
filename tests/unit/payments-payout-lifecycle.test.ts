import { describe, expect, test } from "bun:test";
import {
  canAdvanceTransfer,
  decidePayoutAttempt,
  payoutExecutionMode,
  payoutReference,
  payoutStatusToTransferState,
  resolveProviderStatus,
} from "../../src/server/payments/payout-lifecycle";

const NOW = new Date("2026-12-15T12:00:00.000Z");
const HOUR_AGO = new Date(NOW.getTime() - 60 * 60 * 1000).toISOString();

describe("provider status mapping", () => {
  test("each processor answer maps onto a platform transfer state", () => {
    expect(payoutStatusToTransferState("paid")).toBe("paid");
    expect(payoutStatusToTransferState("failed")).toBe("failed");
    expect(payoutStatusToTransferState("processing")).toBe("processing");
  });

  test("a settled payout is final", () => {
    const resolution = resolveProviderStatus("paid", "failed");
    expect(resolution.allowed).toBe(false);
    expect(resolution.advanceTo).toBeNull();
    expect(resolution.detail).toContain("already recorded as paid");
  });

  test("processing can only move forward", () => {
    expect(resolveProviderStatus("processing", "paid").advanceTo).toBe("paid");
    expect(resolveProviderStatus("processing", "failed").advanceTo).toBe("failed");
    expect(resolveProviderStatus("processing", "processing").advanceTo).toBeNull();
    expect(canAdvanceTransfer("paid", "processing")).toBe(false);
  });
});

describe("payout attempts", () => {
  const base = {
    attempts: 1,
    providerReference: null,
    ambiguous: false,
    createdAt: HOUR_AGO,
    now: NOW,
  };

  test("a fresh attempt may be sent, and the decision says so explicitly", () => {
    const decision = decidePayoutAttempt({ ...base, state: "pending", attempts: 0 });
    expect(decision.action).toBe("send");
    expect(decision.sendMoney).toBe(true);
  });

  test("an ambiguous first call is never re-sent, it is escalated", () => {
    const decision = decidePayoutAttempt({
      ...base,
      state: "pending",
      ambiguous: true,
      attempts: 0,
    });
    expect(decision.action).toBe("escalate");
    expect(decision.sendMoney).toBe(false);
    expect(decision.detail).toContain("provider dashboard");
  });

  test("a processing transfer is polled, never re-sent", () => {
    const decision = decidePayoutAttempt({
      ...base,
      state: "processing",
      providerReference: "trf_123",
    });
    expect(decision.action).toBe("poll_provider");
    expect(decision.sendMoney).toBe(false);
  });

  test("a processing transfer without a reference needs a person", () => {
    const decision = decidePayoutAttempt({ ...base, state: "processing", providerReference: null });
    expect(decision.action).toBe("escalate");
    expect(decision.sendMoney).toBe(false);
  });

  test("a stale transfer is escalated instead of silently waiting forever", () => {
    const decision = decidePayoutAttempt({
      ...base,
      state: "processing",
      providerReference: "trf_123",
      createdAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000).toISOString(),
    });
    expect(decision.action).toBe("escalate");
    expect(decision.detail).toContain("more than 24 hours");
  });

  test("progressing outcomes settle or release without sending money", () => {
    expect(decidePayoutAttempt({ ...base, state: "paid" }).action).toBe("settle");
    expect(decidePayoutAttempt({ ...base, state: "failed" }).action).toBe("release");
    expect(decidePayoutAttempt({ ...base, state: "cancelled" }).action).toBe("blocked");
    for (const state of ["paid", "failed", "cancelled"] as const) {
      expect(decidePayoutAttempt({ ...base, state }).sendMoney).toBe(false);
    }
  });

  test("attempts are capped", () => {
    const decision = decidePayoutAttempt({ ...base, state: "pending", attempts: 3 });
    expect(decision.action).toBe("escalate");
    expect(decision.sendMoney).toBe(false);
  });
});

describe("execution mode", () => {
  test("fixture never sends money", () => {
    const mode = payoutExecutionMode("fixture");
    expect(mode.maySend).toBe(false);
    expect(mode.recordedAs).toBe("none");
  });

  test("test keys are recorded as sandbox, never as live", () => {
    const mode = payoutExecutionMode("test_keys");
    expect(mode.maySend).toBe(true);
    expect(mode.recordedAs).toBe("sandbox");
    expect(mode.detail).toContain("no real money");
  });

  test("live is the only mode recorded as live", () => {
    expect(payoutExecutionMode("live").recordedAs).toBe("live");
  });
});

describe("payout references", () => {
  test("a reference names the payout and the attempt, so it is traceable", () => {
    const id = "8f0a1c74-2a4f-4a1f-8f61-1a2b3c4d5e6f";
    expect(payoutReference(id, 1)).toBe(`ts-payout-${id}-1`);
    expect(payoutReference(id, 2)).not.toBe(payoutReference(id, 1));
  });
});
