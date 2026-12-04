/**
 * Pure helpers for generating a client-side iCalendar (RFC 5545) file for an event.
 *
 * Nothing here contacts a provider, sends email or stores state. The generated `.ics`
 * text is handed to the browser as a Blob download, so the only effect is a local file
 * the member chooses to save. Keep this module dependency-free and deterministic where
 * possible so it can be unit-tested without a DOM.
 */

export type RecurrenceKind = "none" | "weekly" | "biweekly" | "monthly";

export const RECURRENCE_OPTIONS: { value: RecurrenceKind; label: string }[] = [
  { value: "none", label: "Does not repeat" },
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Monthly" },
];

/**
 * Maps loose, human-entered recurrence text (fixtures, imported data, previous builds)
 * onto the small set of kinds this preview can describe. Unknown input is treated as
 * "none" rather than guessed.
 */
export function parseRecurrence(value?: string): RecurrenceKind {
  const normalized = (value ?? "").trim().toLowerCase();
  if (!normalized) return "none";
  if (normalized === "none" || normalized === "never" || normalized === "once") return "none";
  if (normalized.includes("month")) return "monthly";
  if (
    normalized.includes("biweek") ||
    normalized.includes("bi-week") ||
    normalized.includes("fortnight") ||
    /\bevery\s*2\s*weeks?\b/.test(normalized) ||
    normalized.includes("two weeks") ||
    normalized.includes("2 weeks")
  ) {
    return "biweekly";
  }
  if (normalized.includes("week")) return "weekly";
  return "none";
}

/** Plain-language label for a recurrence value, or null when it does not repeat. */
export function describeRecurrence(value?: string): string | null {
  switch (parseRecurrence(value)) {
    case "weekly":
      return "Repeats weekly";
    case "biweekly":
      return "Repeats every 2 weeks";
    case "monthly":
      return "Repeats monthly";
    default:
      return null;
  }
}

/** True only for an absolute, valid `https://` URL — the only meeting links we surface. */
export function isValidMeetingUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const pad = (part: number) => String(part).padStart(2, "0");

/** Formats an ISO timestamp as a UTC iCalendar date-time (`YYYYMMDDTHHMMSSZ`). */
export function toIcsUtc(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Escapes a text value per RFC 5545 §3.3.11 (backslash, semicolon, comma, newlines). */
function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

function rruleFor(recurrence: RecurrenceKind): string | null {
  switch (recurrence) {
    case "weekly":
      return "RRULE:FREQ=WEEKLY;INTERVAL=1";
    case "biweekly":
      return "RRULE:FREQ=WEEKLY;INTERVAL=2";
    case "monthly":
      return "RRULE:FREQ=MONTHLY";
    default:
      return null;
  }
}

/** A stable, safe UID fragment from the event's slug, public URL or title. */
function uidFor(event: { slug?: string; url?: string; title: string }): string {
  const seed = event.slug?.trim() || event.url?.trim() || event.title.trim() || "event";
  const safe = seed.replace(/[^a-zA-Z0-9._@-]+/g, "-").replace(/^-+|-+$/g, "");
  return safe || "event";
}

/**
 * Builds a single-event VCALENDAR string. Times are written as UTC (`...Z`) so the file
 * is portable across calendar clients without depending on the visitor's locale.
 */
export function buildIcsEvent(event: {
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  recurrence?: string;
  slug?: string;
  url?: string;
}): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Scenes//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uidFor(event)}@the-scenes.app`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(event.start)}`,
    `DTEND:${toIcsUtc(event.end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];

  if (event.description?.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description.trim())}`);
  }
  if (event.location?.trim()) {
    lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`);
  }
  if (event.url?.trim()) {
    lines.push(`URL:${escapeIcsText(event.url.trim())}`);
  }

  const rrule = rruleFor(parseRecurrence(event.recurrence));
  if (rrule) lines.push(rrule);

  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

/** Safe `*.ics` download filename derived from the slug or title. */
export function buildIcsFilename(event: { slug?: string; title: string }): string {
  const base = (event.slug?.trim() || event.title.trim() || "event")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${base || "event"}.ics`;
}
