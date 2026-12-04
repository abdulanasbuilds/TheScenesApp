import { describe, expect, test } from "bun:test";
import { creatorCommunityMemberSchema } from "../../src/features/creator/contracts";
import {
  buildEmailConfirmationRedirect,
  isApprovedAuthNextPath,
  normalizeAuthNext,
} from "../../src/features/auth/redirects";

const validMember = {
  id: "3f1c2f4a-1111-4a2b-8c3d-4e5f60718293",
  displayName: "Ama Mensah",
  handle: "ama",
  headline: "Product designer",
  role: "moderator",
  status: "active",
  joinedAt: "2026-11-20T08:30:00.000Z",
};

describe("creator member directory contract", () => {
  test("accepts a fully-formed member row", () => {
    const parsed = creatorCommunityMemberSchema.safeParse(validMember);
    expect(parsed.success).toBe(true);
  });

  test("allows a null headline and null joinedAt for an invited member", () => {
    const parsed = creatorCommunityMemberSchema.safeParse({
      ...validMember,
      headline: null,
      joinedAt: null,
      status: "invited",
    });
    expect(parsed.success).toBe(true);
  });

  test("rejects an unknown role", () => {
    const parsed = creatorCommunityMemberSchema.safeParse({ ...validMember, role: "owner" });
    expect(parsed.success).toBe(false);
  });

  test("rejects a non-uuid id", () => {
    const parsed = creatorCommunityMemberSchema.safeParse({ ...validMember, id: "member-1" });
    expect(parsed.success).toBe(false);
  });
});

describe("auth next allowlist", () => {
  test("accepts the static authenticated routes", () => {
    for (const path of ["/home", "/my-learning", "/dashboard/members", "/dashboard/categories"]) {
      expect(isApprovedAuthNextPath(path)).toBe(true);
    }
  });

  test("accepts bounded dynamic in-app routes", () => {
    expect(isApprovedAuthNextPath("/communities/ai-builders")).toBe(true);
    expect(isApprovedAuthNextPath("/c/ai-builders/classroom")).toBe(true);
    expect(isApprovedAuthNextPath("/creators/ama")).toBe(true);
  });

  test("still rejects scheme, host and query smuggling", () => {
    expect(isApprovedAuthNextPath("https://evil.test/steal")).toBe(false);
    expect(isApprovedAuthNextPath("//evil.test")).toBe(false);
    expect(isApprovedAuthNextPath("/home?next=https://evil.test")).toBe(false);
    expect(isApprovedAuthNextPath("/home#fragment")).toBe(false);
    expect(isApprovedAuthNextPath("/dashboard/members/../courses")).toBe(false);
    expect(normalizeAuthNext("https://evil.test/steal")).toBe("/home");
  });
});

describe("email confirmation redirect keeps a safe next", () => {
  test("allows the settings return path", () => {
    const result = buildEmailConfirmationRedirect(
      new URL("https://app.example.test/settings"),
      "https://app.example.test",
      "/settings",
    );
    expect(result).toBe("https://app.example.test/auth/confirm?next=%2Fsettings");
  });

  test("falls back to onboarding for an unsafe next", () => {
    const result = buildEmailConfirmationRedirect(
      new URL("https://app.example.test/settings"),
      "https://app.example.test",
      "https://evil.test",
    );
    expect(result).toBe("https://app.example.test/auth/confirm?next=%2Fonboarding");
  });
});
