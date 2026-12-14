import { encodeSseEvent, encodeSseHeartbeat } from "./contracts";

/**
 * Real-time delivery loop, extracted from the route so its behaviour is directly testable.
 *
 * The route owns HTTP concerns (auth, headers, 401/503, the `ReadableStream`); this module owns the
 * part that actually decides when to notify the client. It polls a contemporary signature of
 * everything the viewer can see and emits one content-free `update` frame only when that signature
 * changes, plus a periodic heartbeat and a hard rotation. Keeping it free of `server-only` and of
 * `setInterval` globals (timers are injectable) lets a unit test drive it deterministically instead
 * of asserting on source text.
 */

export type TimerHandles = Readonly<{
  setInterval: (handler: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearInterval: (handle: ReturnType<typeof setInterval>) => void;
  setTimeout: (handler: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
}>;

export const DEFAULT_TICK_MS = 1_500;
export const DEFAULT_HEARTBEAT_MS = 15_000;
export const DEFAULT_MAX_LIFETIME_MS = 55_000;
export const SSE_RETRY_HINT = "retry: 3000\n\n";

export type ViewerChangeTailOptions = Readonly<{
  /** Contemporary signature of everything the viewer can see change. */
  readSignature: () => Promise<string>;
  /** The signature at connect time; the first `ready` frame carries it. */
  initialCursor: string;
  /** Receives every encoded frame in order. Throwing here stops the tail. */
  sink: (chunk: string) => void;
  /** Called exactly once when the tail stops, for any reason. */
  onClose?: () => void;
  /** Called when a poll fails; the tail keeps running and retries next tick. */
  onError?: (error: unknown) => void;
  timers?: TimerHandles;
  tickMs?: number;
  heartbeatMs?: number;
  maxLifetimeMs?: number;
}>;

export type ViewerChangeTail = Readonly<{
  start: () => void;
  stop: () => void;
  /** One poll. Exposed so a test can advance the loop without real timers. */
  poll: () => Promise<void>;
  readonly stopped: boolean;
}>;

const systemTimers: TimerHandles = {
  setInterval: (handler, ms) => setInterval(handler, ms),
  clearInterval: (handle) => clearInterval(handle),
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

export function createViewerChangeTail(options: ViewerChangeTailOptions): ViewerChangeTail {
  const timers = options.timers ?? systemTimers;
  const tickMs = options.tickMs ?? DEFAULT_TICK_MS;
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
  const maxLifetimeMs = options.maxLifetimeMs ?? DEFAULT_MAX_LIFETIME_MS;

  let cursor = options.initialCursor;
  let stopped = false;
  let tickHandle: ReturnType<typeof setInterval> | undefined;
  let heartbeatHandle: ReturnType<typeof setInterval> | undefined;
  let lifetimeHandle: ReturnType<typeof setTimeout> | undefined;

  const send = (chunk: string) => {
    if (stopped) return;
    try {
      options.sink(chunk);
    } catch {
      // A failed write means the client is gone; stop rather than retrying a dead stream.
      stop();
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (tickHandle !== undefined) timers.clearInterval(tickHandle);
    if (heartbeatHandle !== undefined) timers.clearInterval(heartbeatHandle);
    if (lifetimeHandle !== undefined) timers.clearTimeout(lifetimeHandle);
    tickHandle = undefined;
    heartbeatHandle = undefined;
    lifetimeHandle = undefined;
    options.onClose?.();
  };

  const poll = async () => {
    if (stopped) return;
    try {
      const next = await options.readSignature();
      if (stopped) return;
      if (next !== cursor) {
        cursor = next;
        send(encodeSseEvent("update", { cursor }));
      }
    } catch (error) {
      options.onError?.(error);
    }
  };

  const start = () => {
    if (stopped) return;
    send(SSE_RETRY_HINT);
    if (stopped) return;
    send(encodeSseEvent("ready", { cursor }));
    if (stopped) return;
    tickHandle = timers.setInterval(() => {
      void poll();
    }, tickMs);
    heartbeatHandle = timers.setInterval(() => send(encodeSseHeartbeat()), heartbeatMs);
    lifetimeHandle = timers.setTimeout(() => {
      send(encodeSseEvent("bye", { reason: "rotate" }));
      stop();
    }, maxLifetimeMs);
  };

  return {
    start,
    stop,
    poll,
    get stopped() {
      return stopped;
    },
  };
}
