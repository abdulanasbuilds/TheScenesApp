import { describe, expect, test } from "bun:test";
import {
  buildFlutterwaveChargeBody,
  buildFlutterwaveSubaccountBody,
  buildFlutterwaveTransferBody,
  buildPaystackRecipientBody,
  buildPaystackSplitInstruction,
  buildPaystackTransferBody,
  normalizeBankList,
  parseFlutterwaveTransferStatus,
  parsePaystackRecipient,
  parsePaystackTransferStatus,
  paystackRecipientType,
} from "../../src/server/payments/provider-shapes";
import { majorToMinor, minorToMajor } from "../../src/server/payments/money-minor";

const GHANA_BANK = {
  type: "bank" as const,
  name: "Ama Mensah",
  accountNumber: "1234567890",
  bankCode: "058",
  currency: "GHS",
};
const GHANA_WALLET = {
  type: "mobile_money" as const,
  name: "Ama Mensah",
  accountNumber: "0244000000",
  bankCode: "MTN",
  currency: "GHS",
};

describe("money representation", () => {
  test("converts minor units to the major units Flutterwave expects", () => {
    expect(minorToMajor(10_199)).toBe(101.99);
    expect(minorToMajor(0)).toBe(0);
    expect(() => minorToMajor(-1)).toThrow();
    expect(() => minorToMajor(10.5)).toThrow();
  });

  test("converts provider major units back to exact minor units", () => {
    expect(majorToMinor(101.99)).toBe(10_199);
    expect(majorToMinor(1.5)).toBe(150);
    // A provider that reports more precision than a currency has is a data error, not a rounding job.
    expect(() => majorToMinor(1.005)).toThrow();
  });
});

describe("Paystack shapes", () => {
  test("chooses the documented recipient type for each rail", () => {
    expect(paystackRecipientType(GHANA_BANK)).toBe("ghipss");
    expect(paystackRecipientType(GHANA_WALLET)).toBe("mobile_money");
    expect(paystackRecipientType({ ...GHANA_BANK, currency: "NGN" })).toBe("nuban");
    expect(paystackRecipientType({ ...GHANA_BANK, currency: "ZAR" })).toBe("basa");
  });

  test("creates a recipient body with the account, bank code and currency", () => {
    expect(buildPaystackRecipientBody({ destination: GHANA_WALLET })).toEqual({
      type: "mobile_money",
      name: "Ama Mensah",
      account_number: "0244000000",
      bank_code: "MTN",
      currency: "GHS",
    });
  });

  test("transfers from the processor balance to a recipient code", () => {
    expect(
      buildPaystackTransferBody({
        recipientCode: "RCP_abc",
        amountMinor: 25_000,
        currency: "GHS",
        reason: "Creator payout",
        reference: "TSC-PAY-1",
      }),
    ).toEqual({
      source: "balance",
      amount: 25_000,
      recipient: "RCP_abc",
      reason: "Creator payout",
      reference: "TSC-PAY-1",
      currency: "GHS",
    });
  });

  test("a split instruction fixes the platform share as a flat transaction charge", () => {
    expect(
      buildPaystackSplitInstruction({
        subaccountCode: "ACCT_creator",
        platformShareMinor: 500,
        currency: "GHS",
      }),
    ).toEqual({
      subaccount: "ACCT_creator",
      transaction_charge: 500,
      bearer: "subaccount",
      currency: "GHS",
    });
    expect(() =>
      buildPaystackSplitInstruction({
        subaccountCode: "ACCT_creator",
        platformShareMinor: -1,
        currency: "GHS",
      }),
    ).toThrow();
  });

  test("reads a recipient code back, and refuses a payload without one", () => {
    expect(
      parsePaystackRecipient({
        status: true,
        data: { recipient_code: "RCP_abc", type: "mobile_money" },
      }),
    ).toEqual({
      recipientCode: "RCP_abc",
      type: "mobile_money",
    });
    expect(parsePaystackRecipient({ status: true, data: {} })).toBeNull();
  });

  test("reads a transfer status and keeps the amount in minor units", () => {
    expect(
      parsePaystackTransferStatus({
        status: true,
        data: {
          status: "success",
          amount: 25_000,
          currency: "GHS",
          recipient: { recipient_code: "RCP_abc" },
        },
      }),
    ).toEqual({
      status: "success",
      amountMinor: 25_000,
      currency: "GHS",
      recipientCode: "RCP_abc",
    });
    expect(parsePaystackTransferStatus({ data: {} })).toBeNull();
  });
});

describe("Flutterwave shapes", () => {
  test("sends amounts in major units and names the beneficiary", () => {
    expect(
      buildFlutterwaveTransferBody({
        destination: GHANA_WALLET,
        amountMinor: 25_000,
        currency: "GHS",
        reason: "Creator payout",
        reference: "TSC-PAY-1",
      }),
    ).toEqual({
      account_bank: "MTN",
      account_number: "0244000000",
      amount: 250,
      currency: "GHS",
      narration: "Creator payout",
      reference: "TSC-PAY-1",
      beneficiary_name: "Ama Mensah",
    });
  });

  test("subaccount creation carries the split type and value", () => {
    expect(
      buildFlutterwaveSubaccountBody({
        accountName: "Ama Studio",
        email: "ama@example.com",
        destination: GHANA_BANK,
        splitType: "percentage",
        splitValue: 5,
        country: "GH",
      }),
    ).toEqual({
      account_bank: "058",
      account_number: "1234567890",
      business_name: "Ama Studio",
      business_email: "ama@example.com",
      country: "GH",
      split_type: "percentage",
      split_value: 5,
    });
    expect(() =>
      buildFlutterwaveSubaccountBody({
        accountName: "Ama Studio",
        email: "ama@example.com",
        destination: GHANA_BANK,
        splitType: "percentage",
        splitValue: 101,
        country: "GH",
      }),
    ).toThrow();
  });

  test("a charge carries subaccount ids only when the sale is split", () => {
    const plain = buildFlutterwaveChargeBody({
      reference: "TSC-1",
      amountMinor: 10_199,
      currency: "GHS",
      email: "buyer@example.com",
      name: "Kofi Buyer",
      callbackUrl: "https://thescenes.example/return",
      description: "Course",
    });
    expect(plain.subaccounts).toBeUndefined();
    expect(plain.amount).toBe(101.99);

    const split = buildFlutterwaveChargeBody({
      reference: "TSC-1",
      amountMinor: 10_199,
      currency: "GHS",
      email: "buyer@example.com",
      name: "Kofi Buyer",
      callbackUrl: "https://thescenes.example/return",
      description: "Course",
      subaccounts: [{ id: "RS_abc", transactionSplitRatio: 95 }],
    });
    expect(split.subaccounts).toEqual([{ id: "RS_abc", transaction_split_ratio: 95 }]);
  });

  test("reads a transfer status back into minor units", () => {
    expect(
      parseFlutterwaveTransferStatus({
        status: "success",
        data: { status: "SUCCESSFUL", amount: 250, currency: "GHS", id: 42 },
      }),
    ).toEqual({
      status: "SUCCESSFUL",
      amountMinor: 25_000,
      currency: "GHS",
      providerReference: "42",
    });
    expect(parseFlutterwaveTransferStatus({ data: {} })).toBeNull();
  });
});

describe("bank list normalisation", () => {
  const entries = [
    { code: "058", name: "Guaranty Trust Bank", currency: "GHS", country: "GH", type: "bank" },
    { code: "MTN", name: "MTN MoMo", currency: "GHS", country: "GH", type: "mobile_money" },
    { code: "044", name: "Access Bank", currency: "NGN", country: "NG", type: "bank" },
    { code: "058", name: "Guaranty Trust Bank", currency: "GHS", country: "GH", type: "bank" },
  ];

  test("keeps only the platform's currency and country, without duplicates", () => {
    const options = normalizeBankList(entries, {
      country: "GH",
      currencies: ["GHS"],
      includeMobileMoney: true,
    });
    expect(options.map((option) => option.code)).toEqual(["058", "MTN"]);
    expect(options.map((option) => option.kind)).toEqual(["bank", "mobile_money"]);
  });

  test("omits mobile money when the provider's capability does not include it", () => {
    const options = normalizeBankList(entries, {
      country: "GH",
      currencies: ["GHS"],
      includeMobileMoney: false,
    });
    expect(options.map((option) => option.code)).toEqual(["058"]);
  });

  test("returns nothing rather than inventing an option", () => {
    expect(
      normalizeBankList([], { country: "GH", currencies: ["GHS"], includeMobileMoney: true }),
    ).toEqual([]);
  });
});
