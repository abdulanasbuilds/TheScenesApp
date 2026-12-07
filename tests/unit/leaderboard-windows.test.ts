import { describe, expect, test } from "bun:test";
import { markdownToBlocks } from "../../src/lib/rich-text";
import {
  LEADERBOARD_WINDOWS,
  leaderboardQuerySchema,
} from "../../src/features/gamification/contracts";

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";

describe("leaderboard windows", () => {
  test("accepts exactly the windows the database can rank", () => {
    expect([...LEADERBOARD_WINDOWS]).toEqual(["week", "month", "all"]);
    for (const window of LEADERBOARD_WINDOWS) {
      const parsed = leaderboardQuerySchema.safeParse({ communityId: COMMUNITY_ID, window });
      expect(parsed.success).toBe(true);
    }
  });

  test("rejects an unknown window instead of silently ranking everything", () => {
    const parsed = leaderboardQuerySchema.safeParse({ communityId: COMMUNITY_ID, window: "year" });
    expect(parsed.success).toBe(false);
  });

  test("rejects a missing window so no default is guessed on the server", () => {
    const parsed = leaderboardQuerySchema.safeParse({ communityId: COMMUNITY_ID });
    expect(parsed.success).toBe(false);
  });

  test("rejects a non-uuid community id", () => {
    const parsed = leaderboardQuerySchema.safeParse({
      communityId: "ai-automation",
      window: "all",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("rich post bodies round-trip through the feed renderer", () => {
  test("formatting written by the editor becomes real blocks", () => {
    const source = [
      "## Weekly build session",
      "",
      "Bring **one real task** and leave with it _running_.",
      "",
      "- pick the task",
      "- automate one step",
      "",
      "```ts",
      "const done = true;",
      "```",
    ].join("\n");

    const blocks = markdownToBlocks(source);
    expect(blocks.map((block) => block.type)).toEqual(["heading", "paragraph", "list", "code"]);
    const heading = blocks[0];
    expect(heading.type === "heading" && heading.level).toBe(2);
  });

  test("a bare video link becomes an embed block, not a paragraph of URL text", () => {
    const blocks = markdownToBlocks("Watch this:\n\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(blocks.some((block) => block.type === "video")).toBe(true);
  });
});
