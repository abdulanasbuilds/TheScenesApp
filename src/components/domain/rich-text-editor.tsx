import { useRef, useState } from "react";
import {
  Bold,
  Code2,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Video,
} from "lucide-react";
import { RichContent } from "@/components/domain/rich-content";
import { parseVideoEmbed } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

/**
 * A real rich text editor for community posts.
 *
 * It writes markdown into a plain textarea — so keyboard, paste and screen readers all behave — and
 * renders the parsed block preview through the same renderer the feed uses. Every toolbar button acts
 * on the current selection, and a button only appears when its action would actually do something.
 */
export type RichTextEditorProps = Readonly<{
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  error?: string;
  /** Uploads one image and resolves to its public URL, or null when it failed. */
  onUploadImage?: (file: File) => Promise<string | null>;
  rows?: number;
}>;

type Span = Readonly<{ start: number; end: number }>;

type Tool = Readonly<{
  icon: typeof Bold;
  label: string;
  apply: (selected: string) => { text: string; caretOffset?: number } | null;
}>;

function wrap(prefix: string, suffix = prefix, placeholder = "text"): Tool["apply"] {
  return (selected) => ({
    text: `${prefix}${selected || placeholder}${suffix}`,
    caretOffset: prefix.length + (selected || placeholder).length,
  });
}

function prefixLines(prefix: string): Tool["apply"] {
  return (selected) => {
    const source = selected || "list item";
    return {
      text: source
        .split("\n")
        .map((line) => `${prefix}${line}`.trimEnd())
        .join("\n"),
    };
  };
}

/** Insert a video embed on its own paragraph, because a bare URL is what the parser recognises. */
function insertVideo(selected: string): { text: string; caretOffset?: number } | null {
  const candidate = selected.trim();
  if (!candidate || !parseVideoEmbed(candidate)) return null;
  return { text: `\n\n${candidate}\n\n` };
}

function imageAlt(name: string): string {
  return name.replace(/[[\]]/g, "").slice(0, 80) || "image";
}

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  placeholder,
  maxLength = 8000,
  required = false,
  error,
  onUploadImage,
  rows = 8,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Tracked in state, not read from the DOM during render, so the toolbar can react to the selection.
  const [span, setSpan] = useState<Span>({ start: 0, end: 0 });

  const selectedText = value.slice(span.start, span.end);
  const videoSelected = Boolean(parseVideoEmbed(selectedText.trim()));

  const replaceSelection = (text: string, caretOffset?: number) => {
    const start = Math.min(span.start, value.length);
    const end = Math.min(Math.max(span.end, start), value.length);
    onChange(`${value.slice(0, start)}${text}${value.slice(end)}`.slice(0, maxLength));
    const caret = start + (caretOffset ?? text.length);
    setSpan({ start: caret, end: caret });
    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(caret, caret);
    });
  };

  const tools: Tool[] = [
    { icon: Bold, label: "Bold", apply: wrap("**") },
    { icon: Italic, label: "Italic", apply: wrap("_") },
    { icon: Heading2, label: "Heading", apply: prefixLines("## ") },
    { icon: List, label: "Bulleted list", apply: prefixLines("- ") },
    { icon: ListOrdered, label: "Numbered list", apply: prefixLines("1. ") },
    { icon: Quote, label: "Quote", apply: prefixLines("> ") },
    { icon: Code2, label: "Inline code", apply: wrap("`", "`", "code") },
    {
      icon: Link2,
      label: "Link (select the text to link first)",
      apply: (selected) => ({ text: `[${selected || "link text"}](https://)` }),
    },
    { icon: Minus, label: "Divider", apply: () => ({ text: "\n\n---\n\n" }) },
    ...(videoSelected ? [{ icon: Video, label: "Embed this video link", apply: insertVideo }] : []),
  ];

  const pickImage = async (file: File) => {
    if (!onUploadImage) return;
    setUploading(true);
    setNotice(null);
    try {
      const url = await onUploadImage(file);
      if (!url) return;
      replaceSelection(`\n\n![${imageAlt(file.name)}](${url})\n\n`);
      setNotice("Image added to your post.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-semibold text-slate-800">
          {label}
          {required ? (
            <span className="text-clay-600" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </label>
        <button
          type="button"
          onClick={() => setShowPreview((current) => !current)}
          className="text-[11px] font-bold text-indigo-700 hover:underline"
        >
          {showPreview ? "Write" : "Preview"}
        </button>
      </div>

      {showPreview ? null : (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-t-lg border border-b-0 border-slate-300 bg-slate-50 p-2">
          {tools.map((tool) => (
            <button
              key={tool.label}
              type="button"
              onClick={() => {
                const result = tool.apply(selectedText);
                if (result) replaceSelection(result.text, result.caretOffset);
              }}
              className="flex h-8 w-8 items-center justify-center rounded text-slate-500 transition-colors hover:bg-white hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label={tool.label}
              title={tool.label}
            >
              <tool.icon className="h-4 w-4" aria-hidden="true" />
            </button>
          ))}
          {onUploadImage ? (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex h-8 w-8 items-center justify-center rounded text-slate-500 transition-colors hover:bg-white hover:text-slate-900 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label="Add an image"
                title="Add an image"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void pickImage(file);
                }}
              />
            </>
          ) : null}
          {uploading ? (
            <span className="ml-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Uploading
            </span>
          ) : null}
          <span className="ml-auto text-[11px] font-medium text-slate-400">
            {value.length.toLocaleString()}/{maxLength.toLocaleString()}
          </span>
        </div>
      )}

      {showPreview ? (
        <div
          className={cn(
            "mt-1.5 min-h-40 rounded-lg border border-slate-300 bg-white px-3 py-2.5",
            error ? "border-clay-400" : "",
          )}
        >
          {value.trim() ? (
            <RichContent source={value} className="text-sm" />
          ) : (
            <p className="text-sm text-slate-400">Nothing to preview yet.</p>
          )}
        </div>
      ) : (
        <textarea
          id={id}
          ref={textareaRef}
          value={value}
          onChange={(event) => {
            onChange(event.target.value.slice(0, maxLength));
            setSpan({ start: event.target.selectionStart, end: event.target.selectionEnd });
          }}
          onSelect={() => {
            const node = textareaRef.current;
            if (!node) return;
            setSpan({ start: node.selectionStart, end: node.selectionEnd });
          }}
          rows={rows}
          placeholder={placeholder}
          required={required}
          aria-invalid={Boolean(error)}
          className={cn(
            "w-full resize-y rounded-b-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200",
            error ? "border-clay-400" : "",
          )}
        />
      )}

      {error ? <p className="mt-1 text-xs font-medium text-clay-700">{error}</p> : null}
      {notice ? <p className="mt-1 text-xs font-medium text-emerald-700">{notice}</p> : null}
    </div>
  );
}
