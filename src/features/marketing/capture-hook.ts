import type { Community, EventItem, Member } from "@/data/types";

/**
 * Marketing screenshot capture hook.
 *
 * The public pages show screenshots of the real application. Taking those screenshots needs a
 * populated tenant, because the shipped fixture catalogue is deliberately empty
 * (`src/data/seed.ts`). `scripts/capture-marketing-shots.ts` runs its own dev server with
 * `CAPTURE_CLIENT_ONLY=1` and installs `window.__scenesCapture` before the app renders; that is the
 * only way a substitute record reaches a component.
 *
 * In the product this module is inert: `window.__scenesCapture` is undefined in every real session,
 * and the capture flag is not set for a dev server, a preview or a production build. No showcase
 * record is bundled into a build or shown to a visitor.
 */

type CaptureData = Readonly<{
  communities?: Array<Pick<Community, "slug" | "name" | "description" | "categorySlug">> &
    Pick<
      Community,
      "slug" | "name" | "description" | "categorySlug" | "creatorHandle" | "creatorName"
    >[];
  members?: Member[];
  events?: EventItem[];
}>;

function captureData(): CaptureData | undefined {
  // A dev build only. The capture script runs `vite dev`; a production or preview bundle drops this
  // branch, so the property is never read there even if someone sets it in a console.
  if (!import.meta.env.DEV || typeof window === "undefined") return undefined;
  return (window as unknown as { __scenesCapture?: CaptureData }).__scenesCapture;
}

/**
 * Return the capture's version of a community when one was installed, otherwise the value passed in.
 *
 * Connected routes render a community fetched from the server, which does not exist during a
 * capture, so the shell keeps its layout and reads the illustrative title, copy and host from here.
 */
export function captureCommunity(community: Community): Community {
  const capture = captureData()?.communities?.[0];
  if (!capture) return community;
  return { ...community, ...capture };
}

/** The capture's illustrative member list, or `undefined` in the product. */
export function captureMembers(): Member[] | undefined {
  return captureData()?.members;
}
/** The capture's illustrative event schedule, or `undefined` in the product. */
export function captureEvents(): EventItem[] | undefined {
  return captureData()?.events;
}
