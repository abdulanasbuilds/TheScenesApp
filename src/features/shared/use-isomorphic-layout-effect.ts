import { useEffect, useLayoutEffect } from "react";

/**
 * Runs a layout effect in the browser and falls back to a no-op effect during SSR.
 *
 * Sandbox stores hydrate from `localStorage` in this effect. Using a layout effect means hydration
 * finishes before the browser paints, so a visitor can never click a button on the first frame and
 * have that action wiped by the hydration dispatch that was queued behind it.
 */
export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
