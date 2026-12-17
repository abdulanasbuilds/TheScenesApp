import { describe, expect, test } from "bun:test";
import { payoutsEnabled, runPayoutSweep } from "../../src/server/payments/payout-sweep.worker";

/**
 * The automatic payout sweep.
 *
 * An automatic withdrawal is the one place where a scheduler mistake costs real money, so the tests
 * are about refusal: the sweep must do nothing unless it was switched on, and it must report why it
 * did nothing rather than pretend it paid.
 */

describe("automatic payouts", () => {
  test("off by default: an unconfigured sweep sends nothing", async () => {
    const summary = await runPayoutSweep({});

    expect(summary.considered).toBe(0);
    expect(summary.paid).toBe(0);
    expect(summary.detail).toContain("switched off");
  });

  test("only the exact value true switches it on", () => {
    expect(payoutsEnabled({ PAYMENTS_PAYOUTS_ENABLED: "true" })).toBe(true);
    expect(payoutsEnabled({ PAYMENTS_PAYOUTS_ENABLED: " TRUE " })).toBe(true);
    expect(payoutsEnabled({ PAYMENTS_PAYOUTS_ENABLED: "false" })).toBe(false);
    expect(payoutsEnabled({ PAYMENTS_PAYOUTS_ENABLED: "yes" })).toBe(false);
    expect(payoutsEnabled({})).toBe(false);
  });

  test("switched on but unconfigured: it says what is missing instead of failing silently", async () => {
    const summary = await runPayoutSweep({ PAYMENTS_PAYOUTS_ENABLED: "true" });

    expect(summary.paid).toBe(0);
    expect(summary.detail).toContain("SUPABASE_URL");
  });

  test("the sweep never reports a payment it did not make", async () => {
    const summary = await runPayoutSweep({ PAYMENTS_PAYOUTS_ENABLED: "true", SUPABASE_URL: "" });
    expect(summary.paid).toBe(0);
    expect(summary.blocked).toBe(0);
  });
});
