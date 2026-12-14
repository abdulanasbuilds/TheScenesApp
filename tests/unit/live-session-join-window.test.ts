import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SESSION_DURATION_MS,
  SESSION_JOIN_LEAD_MS,
  resolveSessionJoinWindow,
} from "../../src/features/events/contracts";

const START = Date.UTC(2026, 11, 20, 17, 0, 0);
const START_ISO = new Date(START).toISOString();
const END = START + 60 * 60 * 1000;
const END_ISO = new Date(END).toISOString();

describe("live session join window", () => {
  test("opens five minutes before the start and not a moment sooner", () => {
    const justBefore = resolveSessionJoinWindow(
      START_ISO,
      END_ISO,
      START - SESSION_JOIN_LEAD_MS - 1,
    );
    expect(justBefore.open).toBe(false);

    const atOpening = resolveSessionJoinWindow(START_ISO, END_ISO, START - SESSION_JOIN_LEAD_MS);
    expect(atOpening.open).toBe(true);
    expect(atOpening.joinOpensAt).toBe(START - SESSION_JOIN_LEAD_MS);
  });

  test("stays open through the session and closes exactly when it ends", () => {
    const atStart = resolveSessionJoinWindow(START_ISO, END_ISO, START);
    expect(atStart.open).toBe(true);
    expect(atStart.ended).toBe(false);

    const atEnd = resolveSessionJoinWindow(START_ISO, END_ISO, END);
    expect(atEnd.open).toBe(true);
    expect(atEnd.ended).toBe(false);

    const afterEnd = resolveSessionJoinWindow(START_ISO, END_ISO, END + 1);
    expect(afterEnd.open).toBe(false);
    expect(afterEnd.ended).toBe(true);
  });

  test("open and ended are never both true", () => {
    for (const now of [START - 10 * 60_000, START, END, END + 60_000]) {
      const window = resolveSessionJoinWindow(START_ISO, END_ISO, now);
      expect(window.open && window.ended).toBe(false);
    }
  });

  test("falls back to a two-hour window when the end is missing or not after the start", () => {
    for (const end of [null, undefined, "", START_ISO, new Date(START - 5000).toISOString()]) {
      const window = resolveSessionJoinWindow(START_ISO, end, START);
      expect(window.endsAt).toBe(START + DEFAULT_SESSION_DURATION_MS);
    }
  });

  test("accepts ISO strings and epoch milliseconds identically", () => {
    const fromStrings = resolveSessionJoinWindow(START_ISO, END_ISO, START);
    const fromNumbers = resolveSessionJoinWindow(START, END, START);
    expect(fromStrings).toEqual(fromNumbers);
  });
});
