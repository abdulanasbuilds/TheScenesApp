import { describe, expect, test } from "bun:test";
import {
  RECURRENCE_OPTIONS,
  buildIcsEvent,
  buildIcsFilename,
  describeRecurrence,
  isValidMeetingUrl,
  parseRecurrence,
  toIcsUtc,
} from "../../src/lib/ics";

describe("parseRecurrence", () => {
  test("defaults to none for empty or unknown input", () => {
    expect(parseRecurrence()).toBe("none");
    expect(parseRecurrence("")).toBe("none");
    expect(parseRecurrence("none")).toBe("none");
    expect(parseRecurrence("somtimes")).toBe("none");
  });

  test("maps loose weekly and biweekly text", () => {
    expect(parseRecurrence("weekly")).toBe("weekly");
    expect(parseRecurrence("Repeats weekly")).toBe("weekly");
    expect(parseRecurrence("WEEKLY")).toBe("weekly");
    expect(parseRecurrence("biweekly")).toBe("biweekly");
    expect(parseRecurrence("bi-weekly")).toBe("biweekly");
    expect(parseRecurrence("every 2 weeks")).toBe("biweekly");
    expect(parseRecurrence("Repeats every 2 weeks")).toBe("biweekly");
    expect(parseRecurrence("fortnightly")).toBe("biweekly");
  });

  test("maps monthly text", () => {
    expect(parseRecurrence("monthly")).toBe("monthly");
    expect(parseRecurrence("Repeats monthly")).toBe("monthly");
  });
});

describe("describeRecurrence", () => {
  test("returns a plain label, or null when it does not repeat", () => {
    expect(describeRecurrence()).toBeNull();
    expect(describeRecurrence("none")).toBeNull();
    expect(describeRecurrence("weekly")).toBe("Repeats weekly");
    expect(describeRecurrence("biweekly")).toBe("Repeats every 2 weeks");
    expect(describeRecurrence("every 2 weeks")).toBe("Repeats every 2 weeks");
    expect(describeRecurrence("monthly")).toBe("Repeats monthly");
  });
});

describe("RECURRENCE_OPTIONS", () => {
  test("lists the four supported kinds", () => {
    expect(RECURRENCE_OPTIONS.map((option) => option.value)).toEqual([
      "none",
      "weekly",
      "biweekly",
      "monthly",
    ]);
  });
});

describe("isValidMeetingUrl", () => {
  test("accepts only absolute https URLs", () => {
    expect(isValidMeetingUrl("https://meet.example.com/room/abc")).toBe(true);
    expect(isValidMeetingUrl("  https://zoom.us/j/12345  ")).toBe(true);
  });

  test("rejects insecure, relative or malformed input", () => {
    expect(isValidMeetingUrl("")).toBe(false);
    expect(isValidMeetingUrl("   ")).toBe(false);
    expect(isValidMeetingUrl("http://meet.example.com/room")).toBe(false);
    expect(isValidMeetingUrl("meet.example.com/room")).toBe(false);
    expect(isValidMeetingUrl("/room/abc")).toBe(false);
    expect(isValidMeetingUrl("javascript:alert(1)")).toBe(false);
    expect(isValidMeetingUrl("not a url")).toBe(false);
  });
});

describe("toIcsUtc", () => {
  test("formats a Z timestamp in UTC", () => {
    expect(toIcsUtc("2026-11-05T17:00:00.000Z")).toBe("20261105T170000Z");
  });

  test("converts an explicit offset to UTC", () => {
    expect(toIcsUtc("2026-11-05T18:30:00+02:00")).toBe("20261105T163000Z");
  });

  test("returns an empty string for an invalid date", () => {
    expect(toIcsUtc("not-a-date")).toBe("");
  });
});

describe("buildIcsEvent", () => {
  const base = {
    title: "Agent architecture teardown",
    description: "A working session",
    location: "Online · https://meet.example.com/room",
    start: "2026-11-05T17:00:00.000Z",
    end: "2026-11-05T18:00:00.000Z",
    slug: "agent-teardown",
  };

  test("wraps a single VEVENT in a VCALENDAR with UTC times", () => {
    const ics = buildIcsEvent(base);
    const lines = ics.replace(/\r\n/g, "\n").trim().split("\n");

    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines[lines.length - 1]).toBe("END:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("DTSTART:20261105T170000Z");
    expect(ics).toContain("DTEND:20261105T180000Z");
    expect(ics).toContain("SUMMARY:Agent architecture teardown");
    expect(ics).toContain("UID:agent-teardown@the-scenes.app");
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
  });

  test("emits the matching RRULE for each recurrence kind", () => {
    expect(buildIcsEvent({ ...base, recurrence: "weekly" })).toContain(
      "RRULE:FREQ=WEEKLY;INTERVAL=1",
    );
    expect(buildIcsEvent({ ...base, recurrence: "biweekly" })).toContain(
      "RRULE:FREQ=WEEKLY;INTERVAL=2",
    );
    expect(buildIcsEvent({ ...base, recurrence: "monthly" })).toContain("RRULE:FREQ=MONTHLY");
    expect(buildIcsEvent({ ...base, recurrence: "none" })).not.toContain("RRULE:");
  });

  test("escapes reserved characters in text fields", () => {
    const ics = buildIcsEvent({
      title: "Budget; planning, review",
      description: "Line one\nLine two\\more",
      location: "Accra, Ghana",
      start: "2026-11-05T17:00:00.000Z",
      end: "2026-11-05T18:00:00.000Z",
      slug: "budget",
    });

    expect(ics).toContain("SUMMARY:Budget\\; planning\\, review");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two\\\\more");
    expect(ics).toContain("LOCATION:Accra\\, Ghana");
  });

  test("includes an optional URL field and omits empty optional fields", () => {
    const withUrl = buildIcsEvent({ ...base, url: "https://thescenes.app/c/demo/events/agent" });
    expect(withUrl).toContain("URL:https://thescenes.app/c/demo/events/agent");

    const minimal = buildIcsEvent({
      title: "Minimal",
      start: "2026-11-05T17:00:00.000Z",
      end: "2026-11-05T18:00:00.000Z",
    });
    expect(minimal).not.toContain("DESCRIPTION:");
    expect(minimal).not.toContain("LOCATION:");
    expect(minimal).not.toContain("URL:");
    expect(minimal).toContain("UID:Minimal@the-scenes.app");
  });
});

describe("buildIcsFilename", () => {
  test("prefers the slug and appends .ics", () => {
    expect(buildIcsFilename({ slug: "agent-teardown", title: "Agent teardown" })).toBe(
      "agent-teardown.ics",
    );
  });

  test("falls back to a slugified title", () => {
    expect(buildIcsFilename({ title: "Budget; Planning, Review!" })).toBe(
      "budget-planning-review.ics",
    );
  });

  test("always returns a safe non-empty filename", () => {
    expect(buildIcsFilename({ title: "" })).toBe("event.ics");
    expect(buildIcsFilename({ title: "   " })).toBe("event.ics");
    expect(buildIcsFilename({ slug: "../../etc/passwd", title: "x" })).toBe("etc-passwd.ics");
  });
});
