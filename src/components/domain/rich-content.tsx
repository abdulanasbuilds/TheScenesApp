import { Check, Copy, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  markdownToBlocks,
  parseInline,
  parseVideoEmbed,
  type InlineSegment,
  type LessonBlock,
} from "@/lib/rich-text";
import { cn } from "@/lib/utils";

function Inline({ text }: { text: string }) {
  const segments = parseInline(text);
  return (
    <>
      {segments.map((segment: InlineSegment, index) => {
        switch (segment.type) {
          case "bold":
            return (
              <strong key={index} className="font-bold text-slate-900">
                {segment.text}
              </strong>
            );
          case "italic":
            return (
              <em key={index} className="italic">
                {segment.text}
              </em>
            );
          case "strike":
            return (
              <span key={index} className="line-through">
                {segment.text}
              </span>
            );
          case "code":
            return (
              <code
                key={index}
                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-indigo-800"
              >
                {segment.text}
              </code>
            );
          case "link": {
            const external = /^https?:\/\//i.test(segment.href);
            return (
              <a
                key={index}
                href={segment.href}
                className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:decoration-indigo-600"
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {segment.text}
              </a>
            );
          }
          default:
            return <span key={index}>{segment.text}</span>;
        }
      })}
    </>
  );
}

const CALLOUT_TONE = {
  tip: {
    frame: "border-emerald-300 bg-emerald-50",
    label: "text-emerald-800",
    body: "text-emerald-950",
    word: "Tip",
  },
  warning: {
    frame: "border-amber-300 bg-amber-50",
    label: "text-amber-800",
    body: "text-amber-950",
    word: "Heads up",
  },
  info: {
    frame: "border-indigo-300 bg-indigo-50",
    label: "text-indigo-800",
    body: "text-indigo-950",
    word: "Note",
  },
} as const;

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
        <span className="font-mono text-[11px] tracking-wide text-slate-400 uppercase">
          {language ?? "code"}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 text-[13px] leading-6 text-slate-100">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

/**
 * Embed a supported external video. The Scenes hosts none of these bytes: the provider's own player
 * is framed and a direct link is always shown as a fallback, in line with the external-links launch
 * policy (ADR-029).
 */
export function VideoEmbed({ url, title }: { url: string; title?: string }) {
  const embed = parseVideoEmbed(url);
  if (!embed) return null;
  const label = title?.trim() || `${embed.label} video`;
  return (
    <figure className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      <div className="relative aspect-video bg-slate-900">
        <iframe
          src={embed.embedUrl}
          title={label}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full"
        />
      </div>
      <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-500">
        <span className="truncate">
          {embed.label} · embedded player. Hosted by {embed.label}, not The Scenes.
        </span>
        <a
          href={embed.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-semibold text-indigo-700 hover:text-indigo-800"
        >
          Open on {embed.label} <ExternalLink className="h-3 w-3" />
        </a>
      </figcaption>
    </figure>
  );
}

function Block({ block }: { block: LessonBlock }) {
  switch (block.type) {
    case "heading": {
      const Tag = block.level <= 2 ? "h2" : block.level === 3 ? "h3" : "h4";
      return (
        <Tag
          className={cn(
            "font-display font-extrabold tracking-tight text-slate-950",
            block.level <= 2 ? "text-2xl" : block.level === 3 ? "text-xl" : "text-lg",
          )}
        >
          <Inline text={block.text} />
        </Tag>
      );
    }
    case "list":
      return block.ordered ? (
        <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-slate-400">
          {block.items.map((item, index) => (
            <li key={index} className="pl-1">
              <Inline text={item} />
            </li>
          ))}
        </ol>
      ) : (
        <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-300">
          {block.items.map((item, index) => (
            <li key={index} className="pl-1">
              <Inline text={item} />
            </li>
          ))}
        </ul>
      );
    case "code":
      return <CodeBlock language={block.language} code={block.code} />;
    case "quote":
      return (
        <blockquote className="border-l-2 border-slate-300 pl-4 text-slate-600 italic">
          {block.text.split("\n").map((line, index) => (
            <p key={index}>
              <Inline text={line} />
            </p>
          ))}
        </blockquote>
      );
    case "callout": {
      const tone = CALLOUT_TONE[block.tone];
      return (
        <div className={cn("rounded-r-lg border-l-4 p-4", tone.frame)}>
          <p className={cn("text-[11px] font-bold tracking-wide uppercase", tone.label)}>
            {tone.word}
          </p>
          <div className={cn("mt-1 text-sm leading-6", tone.body)}>
            {block.text.split("\n").map((line, index) => (
              <p key={index}>
                <Inline text={line} />
              </p>
            ))}
          </div>
        </div>
      );
    }
    case "divider":
      return <hr className="border-slate-200" />;
    case "video":
      return <VideoEmbed url={block.url} />;
    default:
      return (
        <p>
          <Inline text={block.text} />
        </p>
      );
  }
}

/**
 * Render structured lesson content or a markdown string. Lesson bodies already arrive as blocks from
 * the connected catalogue; a raw string is parsed on the fly so community posts and previews share
 * the exact same formatting rules.
 */
export function RichContent({
  blocks,
  source,
  className,
  footer,
}: {
  blocks?: readonly LessonBlock[];
  source?: string;
  className?: string;
  footer?: ReactNode;
}) {
  const resolved = blocks ?? markdownToBlocks(source ?? "");
  if (!resolved.length) return null;
  return (
    <div className={cn("space-y-5 text-[15px] leading-7 text-slate-700", className)}>
      {resolved.map((block, index) => (
        <Block key={index} block={block} />
      ))}
      {footer}
    </div>
  );
}
