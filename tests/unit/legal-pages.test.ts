import { describe, expect, test } from "bun:test";
import { getLegalDocument, legalDocuments } from "../../src/features/legal/content";
import { signedInRedirectTarget } from "../../src/features/auth/lock";

describe("legal documents", () => {
  test("provides each required policy and a clearly inactive Creator Terms document", () => {
    const slugs = legalDocuments.map(({ slug }) => slug);
    expect(slugs).toEqual([
      "terms",
      "privacy",
      "community-guidelines",
      "reporting-and-moderation",
      "account-deletion",
      "copyright",
      "creator-terms",
    ]);
    expect(getLegalDocument("creator-terms")?.status).toBe("not-in-effect");
  });

  test("does not claim account deletion, reporting, appeals or monetization are live", () => {
    const deletion = getLegalDocument("account-deletion");
    const reporting = getLegalDocument("reporting-and-moderation");
    const creatorTerms = getLegalDocument("creator-terms");

    expect(deletion?.sections[0]?.paragraphs.join(" ")).toContain(
      "does not include an account deletion action",
    );
    expect(reporting?.sections[0]?.paragraphs.join(" ")).toContain(
      "does not provide a complete in-product report button",
    );
    expect(creatorTerms?.sections[0]?.paragraphs.join(" ")).toContain(
      "has not launched creator monetization",
    );
  });

  test("documents the account, community, service, privacy, copyright and contact sections", () => {
    const terms = getLegalDocument("terms");
    const privacy = getLegalDocument("privacy");
    const guidelines = getLegalDocument("community-guidelines");
    const copyright = getLegalDocument("copyright");
    const combined = legalDocuments
      .flatMap((document) =>
        document.sections.flatMap((section) => [...section.paragraphs, ...(section.bullets ?? [])]),
      )
      .join(" ");

    expect(terms?.sections.map(({ id }) => id)).toContain("user-content");
    expect(privacy?.sections.map(({ id }) => id)).toContain("cookies");
    expect(guidelines?.sections.map(({ id }) => id)).toContain("enforcement");
    expect(copyright?.sections.map(({ id }) => id)).toContain("report");
    expect(combined).toContain("help@thescenes.app");
  });
});

describe("public access to legal pages", () => {
  test("keeps all legal routes public for signed-in and signed-out visitors", () => {
    for (const pathname of [
      "/legal",
      "/legal/terms",
      "/legal/privacy",
      "/legal/community-guidelines",
      "/legal/reporting-and-moderation",
      "/legal/account-deletion",
      "/legal/copyright",
      "/legal/creator-terms",
    ]) {
      expect(signedInRedirectTarget(pathname, true)).toBeNull();
      expect(signedInRedirectTarget(pathname, false)).toBeNull();
    }
  });
});
