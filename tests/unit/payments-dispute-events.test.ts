import { describe, expect, test } from "bun:test";
import { parseDisputeEvent } from "../../src/server/payments/payment-provider.server";

/**
 * Reading a chargeback notification.
 *
 * The numbers here are the ones that decide how long we have to answer and how much money we hold, so
 * they are checked against the shapes both processors actually send rather than a convenient mock.
 */

describe("chargeback notifications", () => {
  test("a Paystack dispute carries its amount in subunits and a 16-hour window", () => {
    const body = JSON.stringify({
      event: "charge.dispute.create",
      data: {
        id: 482,
        amount: 12_345,
        currency: "GHS",
        transaction_reference: "ts_order_1",
        category: "fraud",
        created_at: "2026-12-15T09:00:00.000Z",
      },
    });
    const dispute = parseDisputeEvent("paystack", body);

    expect(dispute).not.toBeNull();
    expect(dispute!.amountMinor).toBe(12_345);
    expect(dispute!.currency).toBe("GHS");
    expect(dispute!.providerReference).toBe("ts_order_1");
    expect(dispute!.maxResponses).toBe(3);
    expect(dispute!.selfService).toBe(true);
    expect(dispute!.dueAt).toBe("2026-12-16T01:00:00.000Z");
  });

  test("a Flutterwave chargeback carries its amount in major units", () => {
    const body = JSON.stringify({
      event: "chargeback.created",
      data: { id: "cb_9", amount: 123.45, currency: "GHS", tx_ref: "ts_order_2" },
    });
    const dispute = parseDisputeEvent("flutterwave", body);

    expect(dispute).not.toBeNull();
    expect(dispute!.amountMinor).toBe(12_345);
    // Flutterwave answers chargebacks through its support team, so the platform cannot self-serve.
    expect(dispute!.selfService).toBe(false);
    expect(dispute!.maxResponses).toBe(0);
    expect(dispute!.dueAt).toBeNull();
  });

  test("the same dispute id twice is the same dispute", () => {
    const body = JSON.stringify({ event: "charge.dispute.create", data: { id: 7, amount: 100 } });
    expect(parseDisputeEvent("paystack", body)!.providerDisputeId).toBe(
      parseDisputeEvent("paystack", body)!.providerDisputeId,
    );
  });

  test("a charge notification is not mistaken for a dispute", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 1, amount: 100 } });
    expect(parseDisputeEvent("paystack", body)).toBeNull();
  });

  test("a malformed body is refused instead of guessed at", () => {
    expect(parseDisputeEvent("paystack", "not json")).toBeNull();
    expect(
      parseDisputeEvent("paystack", JSON.stringify({ event: "charge.dispute.create" })),
    ).toBeNull();
  });
});
