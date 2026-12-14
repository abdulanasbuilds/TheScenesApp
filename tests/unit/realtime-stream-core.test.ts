import { describe, expect, test } from "bun:test";
import {
  DEFAULT_HEARTBEAT_MS,
  DEFAULT_MAX_LIFETIME_MS,
  DEFAULT_TICK_MS,
  SSE_RETRY_HINT,
  createViewerChangeTail,
  type TimerHandles,
} from "../../src/features/realtime/stream-core";

/**
 * Deterministic timer double: records scheduled callbacks so the test can fire them by hand instead
 * of waiting on real time. `intervals`/`timeouts` let the test assert what was scheduled and what
 * was cleared.
 */
function makeTimerSpy() {
  let nextId = 1;
  const intervals: Array<{ id: number; ms: number; run: () => void }> = [];
  const timeouts: Array<{ id: number; ms: number; run: () => void }> = [];
  const timers: TimerHandles = {
    setInterval: (handler, ms) => {
      const id = nextId++;
      intervals.push({ id, ms, run: handler });
      return id as unknown as ReturnType<typeof setInterval>;
    },
    clearInterval: (handle) => {
      const target = handle as unknown as number;
      const index = intervals.findIndex((entry) => entry.id === target);
      if (index >= 0) intervals.splice(index, 1);
    },
    setTimeout: (handler, ms) => {
      const id = nextId++;
      timeouts.push({ id, ms, run: handler });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: (handle) => {
      const target = handle as unknown as number;
      const index = timeouts.findIndex((entry) => entry.id === target);
      if (index >= 0) timeouts.splice(index, 1);
    },
  };
  return { timers, intervals, timeouts };
}

function frames() {
  const chunks: string[] = [];
  return { chunks, sink: (chunk: string) => chunks.push(chunk) };
}

describe("viewer change tail", () => {
  test("opens with a retry hint and a ready frame carrying the initial cursor", () => {
    const { intervals, timeouts, timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    const tail = createViewerChangeTail({
      initialCursor: "seed",
      readSignature: async () => "seed",
      sink,
      timers,
    });

    tail.start();
    expect(chunks).toEqual([SSE_RETRY_HINT, 'event: ready\ndata: {"cursor":"seed"}\n\n']);
    expect(intervals.map((entry) => entry.ms).sort((a, b) => a - b)).toEqual([
      DEFAULT_TICK_MS,
      DEFAULT_HEARTBEAT_MS,
    ]);
    expect(timeouts.map((entry) => entry.ms)).toEqual([DEFAULT_MAX_LIFETIME_MS]);
  });

  test("emits an update the moment the signature changes", async () => {
    const { timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    let current = "a";
    const tail = createViewerChangeTail({
      initialCursor: "a",
      readSignature: async () => current,
      sink,
      timers,
    });

    tail.start();
    chunks.length = 0;

    // Unchanged: silent, so a viewer is never woken for no reason.
    await tail.poll();
    expect(chunks).toEqual([]);

    // A new message advances the signature: exactly one update frame, with the new cursor.
    current = "b";
    await tail.poll();
    expect(chunks).toEqual(['event: update\ndata: {"cursor":"b"}\n\n']);

    // Still "b": silent again, no duplicate wake-up.
    chunks.length = 0;
    await tail.poll();
    expect(chunks).toEqual([]);
  });

  test("a poll failure is reported but does not tear down the stream", async () => {
    const { timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    const errors: unknown[] = [];
    let attempt = 0;
    const tail = createViewerChangeTail({
      initialCursor: "x",
      readSignature: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("transient");
        return "y";
      },
      sink,
      timers,
      onError: (error) => errors.push(error),
    });

    tail.start();
    chunks.length = 0;
    await tail.poll();
    expect(errors).toHaveLength(1);
    expect(tail.stopped).toBe(false);

    await tail.poll();
    expect(chunks).toEqual(['event: update\ndata: {"cursor":"y"}\n\n']);
  });

  test("heartbeat keeps an idle connection warm", () => {
    const { intervals, timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    const tail = createViewerChangeTail({
      initialCursor: "a",
      readSignature: async () => "a",
      sink,
      timers,
    });

    tail.start();
    chunks.length = 0;
    const heartbeat = intervals.find((entry) => entry.ms === DEFAULT_HEARTBEAT_MS);
    expect(heartbeat).toBeDefined();
    heartbeat?.run();
    expect(chunks).toEqual([": ping\n\n"]);
  });

  test("rotation sends bye, closes once and clears every timer", () => {
    const { intervals, timeouts, timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    let closed = 0;
    const tail = createViewerChangeTail({
      initialCursor: "a",
      readSignature: async () => "a",
      sink,
      timers,
      onClose: () => {
        closed += 1;
      },
    });

    tail.start();
    chunks.length = 0;
    const lifetime = timeouts.find((entry) => entry.ms === DEFAULT_MAX_LIFETIME_MS);
    expect(lifetime).toBeDefined();
    lifetime?.run();

    expect(chunks).toEqual(['event: bye\ndata: {"reason":"rotate"}\n\n']);
    expect(tail.stopped).toBe(true);
    expect(closed).toBe(1);
    expect(intervals).toHaveLength(0);
    expect(timeouts).toHaveLength(0);
  });

  test("stop is idempotent and a stopped tail emits nothing more", async () => {
    const { intervals, timers } = makeTimerSpy();
    const { chunks, sink } = frames();
    let closed = 0;
    let current = "a";
    const tail = createViewerChangeTail({
      initialCursor: "a",
      readSignature: async () => current,
      sink,
      timers,
      onClose: () => {
        closed += 1;
      },
    });

    tail.start();
    tail.stop();
    tail.stop();
    expect(closed).toBe(1);
    expect(intervals).toHaveLength(0);

    chunks.length = 0;
    current = "b";
    await tail.poll();
    expect(chunks).toEqual([]);
    expect(tail.stopped).toBe(true);
  });

  test("a failed write closes the stream instead of looping on a dead client", () => {
    const { intervals, timeouts, timers } = makeTimerSpy();
    let closed = 0;
    const tail = createViewerChangeTail({
      initialCursor: "a",
      readSignature: async () => "a",
      sink: () => {
        throw new Error("client gone");
      },
      timers,
      onClose: () => {
        closed += 1;
      },
    });

    expect(() => tail.start()).not.toThrow();
    expect(tail.stopped).toBe(true);
    expect(closed).toBe(1);
    // Nothing is left scheduled once the write has failed.
    expect(intervals).toHaveLength(0);
    expect(timeouts).toHaveLength(0);
  });
});
