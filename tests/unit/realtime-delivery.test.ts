import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIVE_UPDATE_EVENT,
  buildSyncSignature,
  encodeSseEvent,
  encodeSseHeartbeat,
} from "../../src/features/realtime/contracts";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string) => readFileSync(path.resolve(here, "../..", relative), "utf8");

describe("real-time change signature", () => {
  const base = {
    conversations: [
      { id: "c1", lastMessageAt: "2026-12-14T10:00:00.000Z", unread: 0 },
      { id: "c2", lastMessageAt: "2026-12-14T09:00:00.000Z", unread: 1 },
    ],
    newestNotificationId: "n1",
    unreadNotifications: 2,
  };

  test("is deterministic regardless of conversation order", () => {
    const reordered = {
      ...base,
      conversations: [...base.conversations].reverse(),
    };
    expect(buildSyncSignature(base)).toBe(buildSyncSignature(reordered));
  });

  test("content is not recoverable from the signature", () => {
    const signature = buildSyncSignature({
      conversations: [{ id: "c1", lastMessageAt: "2026-12-14T10:00:00.000Z", unread: 0 }],
      newestNotificationId: null,
      unreadNotifications: 0,
    });
    expect(signature).not.toContain("secret message");
    // Only ids, timestamps and counts are present.
    expect(signature).toBe("c1:2026-12-14T10:00:00.000Z:0|n:|u:0");
  });

  test("changes when a message advances the last-message time", () => {
    const next = buildSyncSignature({
      ...base,
      conversations: [
        { id: "c1", lastMessageAt: "2026-12-14T10:05:00.000Z", unread: 1 },
        base.conversations[1]!,
      ],
    });
    expect(next).not.toBe(buildSyncSignature(base));
  });

  test("changes when a notification is read (unread count drops)", () => {
    expect(buildSyncSignature({ ...base, unreadNotifications: 1 })).not.toBe(
      buildSyncSignature(base),
    );
  });

  test("changes when a new notification arrives", () => {
    expect(buildSyncSignature({ ...base, newestNotificationId: "n2" })).not.toBe(
      buildSyncSignature(base),
    );
  });

  test("is empty-safe for a viewer with no activity", () => {
    expect(
      buildSyncSignature({
        conversations: [],
        newestNotificationId: null,
        unreadNotifications: 0,
      }),
    ).toBe("|n:|u:0");
  });
});

describe("server-sent event framing", () => {
  test("encodes a named event with a single-line JSON payload", () => {
    expect(encodeSseEvent(LIVE_UPDATE_EVENT, { cursor: "abc" })).toBe(
      'event: update\ndata: {"cursor":"abc"}\n\n',
    );
  });

  test("encodes a comment heartbeat", () => {
    expect(encodeSseHeartbeat()).toBe(": ping\n\n");
  });

  test("the shared event name is stable", () => {
    expect(LIVE_UPDATE_EVENT).toBe("update");
  });
});

describe("stream route contract", () => {
  const route = read("src/routes/api/realtime/stream.ts");

  test("authenticates and answers 401 to an anonymous caller", () => {
    expect(route).toContain("openViewerSyncSession");
    expect(route).toContain("status: 401");
  });

  test("serves an unbuffered event stream and never caches", () => {
    expect(route).toContain("text/event-stream");
    expect(route).toContain("no-store, no-transform");
    expect(route).toContain("x-accel-buffering");
  });

  test("delegates the loop to the tested change tail and bounds its lifetime", () => {
    const core = read("src/features/realtime/stream-core.ts");
    expect(route).toContain("createViewerChangeTail");
    expect(route).toContain("DEFAULT_MAX_LIFETIME_MS");
    expect(core).toContain('encodeSseEvent("bye"');
    expect(core).toContain('SSE_RETRY_HINT = "retry: 3000\\n\\n"');
  });

  test("only emits the content-free change signal", () => {
    expect(route).toContain("readViewerSyncSignature");
    expect(route).not.toMatch(/enqueue\(.*\b(body|title|message)\b/i);
  });
});

describe("client subscription contract", () => {
  const hook = read("src/features/realtime/use-live-updates.ts");

  test("subscribes with credentials and the shared event name", () => {
    expect(hook).toContain('new EventSource("/api/realtime/stream"');
    expect(hook).toContain("withCredentials: true");
    expect(hook).toContain("LIVE_UPDATE_EVENT");
  });

  test("stops retrying after repeated failures and refreshes on focus", () => {
    expect(hook).toContain("failures >= 5");
    expect(hook).toContain('addEventListener("focus"');
  });
});
