import { describe, expect, test } from "bun:test";
import {
  blocksToMarkdown,
  markdownToBlocks,
  parseInline,
  parseVideoEmbed,
} from "../../src/lib/rich-text";

describe("parseVideoEmbed", () => {
  test("parses every YouTube URL shape to a privacy-friendly embed", () => {
    const watch = parseVideoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(watch?.provider).toBe("youtube");
    expect(watch?.id).toBe("dQw4w9WgXcQ");
    expect(watch?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(watch?.watchUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");

    expect(parseVideoEmbed("https://youtu.be/dQw4w9WgXcQ")?.id).toBe("dQw4w9WgXcQ");
    expect(parseVideoEmbed("https://www.youtube.com/embed/dQw4w9WgXcQ")?.id).toBe("dQw4w9WgXcQ");
    expect(parseVideoEmbed("https://youtube.com/shorts/dQw4w9WgXcQ")?.id).toBe("dQw4w9WgXcQ");
  });

  test("carries a YouTube start timestamp into the embed URL", () => {
    const embed = parseVideoEmbed("https://youtu.be/dQw4w9WgXcQ?t=90");
    expect(embed?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90");
  });

  test("parses Vimeo, Loom and Wistia", () => {
    expect(parseVideoEmbed("https://vimeo.com/123456789")?.provider).toBe("vimeo");
    expect(parseVideoEmbed("https://player.vimeo.com/video/123456789")?.embedUrl).toBe(
      "https://player.vimeo.com/video/123456789",
    );
    expect(parseVideoEmbed("https://www.loom.com/share/abcdefghijklmnop")?.embedUrl).toBe(
      "https://www.loom.com/embed/abcdefghijklmnop",
    );
    expect(parseVideoEmbed("https://acme.wistia.com/medias/abc123def")?.provider).toBe("wistia");
  });

  test("returns null for unsupported or unsafe input", () => {
    expect(parseVideoEmbed("https://example.com/video")).toBeNull();
    expect(parseVideoEmbed("not a url")).toBeNull();
    expect(parseVideoEmbed("javascript:alert(1)")).toBeNull();
    expect(parseVideoEmbed("https://vimeo.com/not-a-number")).toBeNull();
    expect(parseVideoEmbed("https://www.youtube.com/")).toBeNull();
  });
});

describe("markdownToBlocks", () => {
  test("parses headings, paragraphs and dividers", () => {
    const blocks = markdownToBlocks("# Heading\n\nA paragraph.\n\n---");
    expect(blocks).toEqual([
      { type: "heading", level: 1, text: "Heading" },
      { type: "paragraph", text: "A paragraph." },
      { type: "divider" },
    ]);
  });

  test("parses ordered and unordered lists", () => {
    const blocks = markdownToBlocks("- one\n- two\n\n1. first\n2. second");
    expect(blocks).toEqual([
      { type: "list", ordered: false, items: ["one", "two"] },
      { type: "list", ordered: true, items: ["first", "second"] },
    ]);
  });

  test("parses fenced code with a language", () => {
    const blocks = markdownToBlocks("```ts\nconst a = 1;\n```");
    expect(blocks).toEqual([{ type: "code", language: "ts", code: "const a = 1;" }]);
  });

  test("parses quotes and GitHub-style callouts", () => {
    const blocks = markdownToBlocks("> Just a quote\n\n> [!TIP]\n> Ship the smallest thing.");
    expect(blocks[0]).toEqual({ type: "quote", text: "Just a quote" });
    expect(blocks[1]).toEqual({ type: "callout", tone: "tip", text: "Ship the smallest thing." });
  });

  test("promotes a bare supported video URL to a video block", () => {
    const blocks = markdownToBlocks("https://youtu.be/dQw4w9WgXcQ");
    expect(blocks).toEqual([{ type: "video", url: "https://youtu.be/dQw4w9WgXcQ" }]);
  });

  test("joins wrapped paragraph lines and caps the block count", () => {
    expect(markdownToBlocks("line one\nline two")).toEqual([
      { type: "paragraph", text: "line one line two" },
    ]);
    const many = markdownToBlocks(Array.from({ length: 150 }, (_, i) => `para ${i}`).join("\n\n"));
    expect(many.length).toBe(100);
  });
});

describe("blocksToMarkdown", () => {
  test("round-trips a representative document", () => {
    const source = [
      "# Overview",
      "",
      "Intro **bold** text with a [link](https://thescenes.app).",
      "",
      "- one",
      "- two",
      "",
      "```js",
      "console.log(1)",
      "```",
      "",
      "> [!WARNING]",
      "> Careful.",
      "",
      "https://youtu.be/dQw4w9WgXcQ",
    ].join("\n");

    const blocks = markdownToBlocks(source);
    const again = markdownToBlocks(blocksToMarkdown(blocks));
    expect(again).toEqual(blocks);
  });
});

describe("parseInline", () => {
  test("splits bold, italic, strike, code and links", () => {
    expect(parseInline("a **b** c")).toEqual([
      { type: "text", text: "a " },
      { type: "bold", text: "b" },
      { type: "text", text: " c" },
    ]);
    expect(parseInline("~~gone~~")).toEqual([{ type: "strike", text: "gone" }]);
    expect(parseInline("`code`")).toEqual([{ type: "code", text: "code" }]);
    expect(parseInline("*em*")).toEqual([{ type: "italic", text: "em" }]);
    expect(parseInline("[x](https://a.dev)")).toEqual([
      { type: "link", text: "x", href: "https://a.dev" },
    ]);
  });

  test("leaves plain text untouched", () => {
    expect(parseInline("nothing special")).toEqual([{ type: "text", text: "nothing special" }]);
  });
});
