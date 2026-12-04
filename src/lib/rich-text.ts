/**
 * Rich text primitives shared by connected lesson content and community posts.
 *
 * The connected lesson body is versioned JSONB that stores an array of typed blocks. This module
 * owns the pure parsing/serialisation so the editor (markdown in, blocks out), the contract
 * (zod validation) and the renderer all agree on one shape. Nothing here touches the DOM, the
 * network, or a database, so every function is safe to unit test and reuse on the server.
 */

/** Providers whose videos may be embedded. Playback stays with the provider; The Scenes hosts none. */
export const VIDEO_PROVIDERS = ["youtube", "vimeo", "loom", "wistia"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export type VideoEmbed = Readonly<{
  provider: VideoProvider;
  id: string;
  /** Privacy-friendly player URL for the iframe. */
  embedUrl: string;
  /** Canonical page URL a reader can open directly. */
  watchUrl: string;
  /** Human label for the player fallback link. */
  label: string;
}>;

export type InlineSegment =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "italic"; text: string }
  | { type: "strike"; text: string }
  | { type: "code"; text: string }
  | { type: "link"; text: string; href: string };

export type LessonBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "callout"; tone: "tip" | "warning" | "info"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; language?: string; code: string }
  | { type: "quote"; text: string }
  | { type: "divider" }
  | { type: "video"; url: string };

export const MAX_LESSON_BLOCKS = 100;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,}$/;
const VIMEO_ID = /^\d{5,}$/;
const LOOM_ID = /^[A-Za-z0-9]{16,}$/;
const WISTIA_ID = /^[A-Za-z0-9]{6,}$/;

function safeUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url;
  } catch {
    return null;
  }
}

function toYoutube(url: URL): VideoEmbed | null {
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID.test(id) ? youtubeEmbed(id, url.searchParams.get("t")) : null;
  }
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  const segments = url.pathname.split("/").filter(Boolean);
  if (url.pathname === "/watch") {
    const id = url.searchParams.get("v") ?? "";
    return YOUTUBE_ID.test(id) ? youtubeEmbed(id, url.searchParams.get("t")) : null;
  }
  const [prefix, id] = segments;
  if (prefix && id && ["embed", "shorts", "live", "v"].includes(prefix) && YOUTUBE_ID.test(id)) {
    return youtubeEmbed(id, url.searchParams.get("t"));
  }
  return null;
}

function youtubeEmbed(id: string, start: string | null): VideoEmbed {
  const seconds = start ? Number.parseInt(start.replace(/\D/g, ""), 10) : Number.NaN;
  const suffix = Number.isFinite(seconds) && seconds > 0 ? `?start=${seconds}` : "";
  return {
    provider: "youtube",
    id,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}${suffix}`,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    label: "YouTube",
  };
}

function toVimeo(url: URL): VideoEmbed | null {
  const host = url.hostname.replace(/^www\./, "");
  if (host === "player.vimeo.com") {
    const [keyword, id] = url.pathname.split("/").filter(Boolean);
    if (keyword !== "video" || !id || !VIMEO_ID.test(id)) return null;
    return vimeoEmbed(id);
  }
  if (host !== "vimeo.com") return null;
  const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
  return VIMEO_ID.test(id) ? vimeoEmbed(id) : null;
}

function vimeoEmbed(id: string): VideoEmbed {
  return {
    provider: "vimeo",
    id,
    embedUrl: `https://player.vimeo.com/video/${id}`,
    watchUrl: `https://vimeo.com/${id}`,
    label: "Vimeo",
  };
}

function toLoom(url: URL): VideoEmbed | null {
  const host = url.hostname.replace(/^www\./, "");
  if (host !== "loom.com") return null;
  const [keyword, id] = url.pathname.split("/").filter(Boolean);
  if (!keyword || !id || !["share", "embed", "v"].includes(keyword) || !LOOM_ID.test(id)) {
    return null;
  }
  return {
    provider: "loom",
    id,
    embedUrl: `https://www.loom.com/embed/${id}`,
    watchUrl: `https://www.loom.com/share/${id}`,
    label: "Loom",
  };
}

function toWistia(url: URL): VideoEmbed | null {
  const host = url.hostname.replace(/^www\./, "");
  if (!host.endsWith("wistia.com") && host !== "wi.st") return null;
  const segments = url.pathname.split("/").filter(Boolean);
  const id =
    host === "wi.st"
      ? (segments[0] ?? "")
      : segments[segments.length - 1] === "medias"
        ? ""
        : (segments[segments.indexOf("medias") + 1] ?? segments[segments.length - 1] ?? "");
  if (!id || !WISTIA_ID.test(id)) return null;
  return {
    provider: "wistia",
    id,
    embedUrl: `https://fast.wistia.net/embed/iframe/${id}`,
    watchUrl: `https://fast.wistia.net/embed/iframe/${id}`,
    label: "Wistia",
  };
}

/**
 * Parse a supported video URL into an embed descriptor. YouTube, Vimeo, Loom and Wistia are
 * supported; anything else returns null so callers fall back to a normal link.
 */
export function parseVideoEmbed(value: string): VideoEmbed | null {
  const url = safeUrl(value);
  if (!url) return null;
  return toYoutube(url) ?? toVimeo(url) ?? toLoom(url) ?? toWistia(url);
}

const CALLOUT_MARKER = /^>\s*\[!(TIP|WARNING|INFO)\]\s*$/i;

function collectWhile(
  lines: string[],
  start: number,
  predicate: (line: string) => boolean,
): number {
  let index = start;
  while (index < lines.length && predicate(lines[index])) index += 1;
  return index;
}

/**
 * Parse lightweight markdown into typed lesson blocks. Supports headings, paragraphs, ordered and
 * unordered lists, fenced code, blockquotes, GitHub-style callouts (`> [!TIP]`), dividers, and a
 * bare supported video URL on its own line. Output is capped at {@link MAX_LESSON_BLOCKS}.
 */
export function markdownToBlocks(source: string): LessonBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: LessonBlock[] = [];
  let index = 0;

  while (index < lines.length && blocks.length < MAX_LESSON_BLOCKS) {
    const line = lines[index];

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    const fence = /^```\s*([A-Za-z0-9+#.-]*)\s*$/.exec(line);
    if (fence) {
      const language = fence[1] || undefined;
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(
        language
          ? { type: "code", language, code: code.join("\n") }
          : { type: "code", code: code.join("\n") },
      );
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push({ type: "divider" });
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 4) as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: heading[2].trim() });
      index += 1;
      continue;
    }

    const callout = CALLOUT_MARKER.exec(line.trim());
    if (callout) {
      const tone = callout[1].toLowerCase() as "tip" | "warning" | "info";
      const body: string[] = [];
      index += 1;
      const end = collectWhile(lines, index, (candidate) => /^>\s?/.test(candidate));
      for (; index < end; index += 1) body.push(lines[index].replace(/^>\s?/, ""));
      blocks.push({ type: "callout", tone, text: body.join("\n").trim() });
      continue;
    }

    if (/^>\s?/.test(line)) {
      const end = collectWhile(lines, index, (candidate) => /^>\s?/.test(candidate));
      const body: string[] = [];
      for (; index < end; index += 1) body.push(lines[index].replace(/^>\s?/, ""));
      blocks.push({ type: "quote", text: body.join("\n").trim() });
      continue;
    }

    const unordered = /^\s*[-*+]\s+/.test(line);
    const ordered = /^\s*\d+[.)]\s+/.test(line);
    if (unordered || ordered) {
      const marker = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const next = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const items: string[] = [];
      while (index < lines.length && next.test(lines[index])) {
        items.push(lines[index].replace(marker, "").trim());
        index += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const video = parseVideoEmbed(line.trim());
    if (video) {
      blocks.push({ type: "video", url: line.trim() });
      index += 1;
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !/^```/.test(lines[index]) &&
      !/^(#{1,6})\s+/.test(lines[index]) &&
      !/^>\s?/.test(lines[index]) &&
      !/^\s*([-*+]|\d+[.)])\s+/.test(lines[index]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[index].trim()) &&
      !parseVideoEmbed(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
  }

  return blocks;
}

/** Serialise typed blocks back to markdown so a lesson can be edited as plain text. */
export function blocksToMarkdown(blocks: readonly LessonBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "paragraph":
          return block.text;
        case "heading":
          return `${"#".repeat(block.level)} ${block.text}`;
        case "callout":
          return `> [!${block.tone.toUpperCase()}]\n${block.text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n")}`;
        case "list":
          return block.items
            .map((item, position) => (block.ordered ? `${position + 1}. ${item}` : `- ${item}`))
            .join("\n");
        case "code":
          return `\`\`\`${block.language ?? ""}\n${block.code}\n\`\`\``;
        case "quote":
          return block.text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n");
        case "divider":
          return "---";
        case "video":
          return block.url;
      }
    })
    .join("\n\n");
}

const INLINE_TOKEN =
  /(`[^`]+`)|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*]+\*)|(_[^_]+_)|(~~[^~]+~~)|(\[[^\]]+\]\([^)\s]+\))/g;

/** Split a line into inline formatting segments (bold, italic, strike, code, links). */
export function parseInline(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(INLINE_TOKEN)) {
    const start = match.index ?? 0;
    if (start > lastIndex) segments.push({ type: "text", text: text.slice(lastIndex, start) });
    const token = match[0];
    if (token.startsWith("`")) {
      segments.push({ type: "code", text: token.slice(1, -1) });
    } else if (token.startsWith("**") || token.startsWith("__")) {
      segments.push({ type: "bold", text: token.slice(2, -2) });
    } else if (token.startsWith("~~")) {
      segments.push({ type: "strike", text: token.slice(2, -2) });
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      if (link) segments.push({ type: "link", text: link[1], href: link[2] });
      else segments.push({ type: "text", text: token });
    } else {
      segments.push({ type: "italic", text: token.slice(1, -1) });
    }
    lastIndex = start + token.length;
  }
  if (lastIndex < text.length) segments.push({ type: "text", text: text.slice(lastIndex) });
  return segments;
}
