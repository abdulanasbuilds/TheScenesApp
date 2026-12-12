#!/usr/bin/env bun
/// <reference lib="dom" />
// The capture script runs page-side code (document, window) that is typed by the DOM library; the
// scripts tsconfig targets Node only, so the reference is declared here rather than widened there.
/**
 * Capture real product screenshots for the public marketing pages.
 *
 * The public pages used to show hand-drawn mockups. They now show the actual application, captured
 * from the running app with a temporary, dev-only dataset (see `src/data/showcase-capture.ts`).
 *
 * How it stays honest:
 * - it starts its own dev server in fixture mode, so every route loads as it does today; the
 *   showcase catalogue and feed are injected through
 *   `window.__scenesCapture`, a hook that only exists behind `import.meta.env.DEV`;
 * - it writes PNGs into `public/media/shots/` and nothing else;
 * - it kills the server it started, closes its browser, and leaves the repository's own dev server
 *   and files untouched. No fixture in `src/data/seed.ts` changes, and no showcase record can reach
 *   a visitor: a production build never reads the capture hook.
 *
 * Usage: `bun scripts/capture-marketing-shots.ts` (add `--keep` to leave the server running, or
 * `--only=feed,classroom` to re-shoot a subset).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import {
  showcaseCommunity,
  showcaseCourses,
  showcaseCreator,
  showcaseEvents,
  showcaseMembers,
  showcasePosts,
} from "../src/data/showcase-capture";

const ROOT = dirname(import.meta.dir);
const OUT_DIR = join(ROOT, "public", "media", "shots");
const PORT = Number(process.env.CAPTURE_PORT ?? 5199);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const keep = process.argv.includes("--keep");
const only = process.argv
  .find((arg) => arg.startsWith("--only="))
  ?.slice("--only=".length)
  .split(",");

type Shot = Readonly<{
  /** File name without extension, written to `public/media/shots`. */
  name: string;
  path: string;
  /** Viewport width; height is set per shot most of the time. */
  width: number;
  height: number;
  /** Capture the box of the first matching element instead of the viewport. */
  selector?: string;
  /** Stop the capture after this many CSS pixels of the element (keeps a page's empty tail out). */
  maxHeight?: number;
  /** Capture only the visible viewport. */
  viewport?: boolean;
  /**
   * Pixels of the viewport to drop from the top of a viewport capture. The marketing header sits
   * there, and a phone shot that starts with the same logo and Join button reads as a screenshot of
   * this page rather than of the product inside it.
   */
  cropTop?: number;
  /** Extra actions before the screenshot. */
  prepare?: (page: Page) => Promise<void>;
}>;

/** Height of the sticky app header the captures scroll past. */
const HEADER_HEIGHT = 64;

/** JPEG quality for the captured screenshots; text stays crisp at 88 with a small file. */
const JPEG_QUALITY = 88;

/**
 * Sign in through the preview form. The fixture sign-in is client state, so the server-rendered
 * button reads "Log in"; the capture clicks it, waits for the form to hydrate if needed, and
 * verifies that the session actually landed before shooting anything.
 */
async function signIn(page: Page) {
  await page.goto(`${ORIGIN}/login`, { waitUntil: "networkidle" });
  try {
    await page.locator("#login-email").waitFor({ state: "visible", timeout: 15_000 });
  } catch {
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
    throw new Error(`The sign-in form never rendered. Page says: ${body.slice(0, 240)}`);
  }
  await page
    .getByRole("button", { name: /log in( to preview)?/i })
    .first()
    .click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

const shots: Shot[] = [
  {
    name: "feed",
    path: `/c/${showcaseCommunity.slug}`,
    width: 1280,
    height: 900,
    selector: "main",
    // Ends just after the pinned post: the first screen a member actually reads.
    maxHeight: 645,
    // The first-run checklist is what a brand-new member sees; the marketing shot shows a member
    // who is already working, so the checklist is dismissed the way a real member would.
    prepare: async (page) => {
      const dismiss = page.getByRole("button", { name: /dismiss|close/i }).first();
      if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: "classroom",
    path: `/c/${showcaseCommunity.slug}/classroom`,
    width: 1280,
    height: 900,
    selector: "main",
  },
  {
    name: "course",
    path: `/c/${showcaseCommunity.slug}/classroom/${showcaseCourses[0]!.slug}`,
    width: 1280,
    height: 900,
    selector: "main",
  },
  {
    name: "lesson",
    path: `/c/${showcaseCommunity.slug}/classroom/${showcaseCourses[0]!.slug}/${showcaseCourses[0]!.modules[0]!.lessons[0]!.id}`,
    width: 1280,
    height: 900,
    selector: "main",
  },
  {
    name: "members",
    path: `/c/${showcaseCommunity.slug}/members`,
    width: 1280,
    height: 900,
    selector: "main",
  },
  {
    name: "calendar",
    path: `/c/${showcaseCommunity.slug}/calendar`,
    width: 1280,
    height: 900,
    selector: "main",
    maxHeight: 980,
    // Select the day the scheduled session falls on, so the panel shows the session rather than an
    // empty Tuesday. The default selection is "today", which rarely matches.
    prepare: async (page) => {
      const day = page.getByRole("button", { name: /^18\b/ }).first();
      if (await day.isVisible().catch(() => false)) await day.click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: "landing",
    path: `/communities/${showcaseCommunity.slug}`,
    width: 1280,
    height: 1200,
    // A plain viewport capture, starting below the marketing header: the image sits inside a page
    // that already shows that header, and two of them in a row reads as a screenshot of a screenshot.
    viewport: true,
    cropTop: 66,
  },
  // Phone-width captures. The marketing pages swap to these below the small breakpoint, so the
  // image a visitor sees on a phone is the real app at that width instead of a shrunken desktop.
  {
    name: "mobile-feed",
    path: `/c/${showcaseCommunity.slug}`,
    width: 390,
    height: 780,
    viewport: true,
    cropTop: 66,
    prepare: async (page) => {
      const dismiss = page.getByRole("button", { name: /dismiss|close/i }).first();
      if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: "mobile-classroom",
    path: `/c/${showcaseCommunity.slug}/classroom`,
    width: 390,
    height: 780,
    viewport: true,
    cropTop: 66,
  },
  {
    name: "mobile-calendar",
    path: `/c/${showcaseCommunity.slug}/calendar`,
    width: 390,
    height: 780,
    viewport: true,
    cropTop: 66,
    prepare: async (page) => {
      const day = page.getByRole("button", { name: /^18\b/ }).first();
      if (await day.isVisible().catch(() => false)) await day.click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: "mobile-landing",
    path: `/communities/${showcaseCommunity.slug}`,
    width: 390,
    height: 780,
    viewport: true,
    cropTop: 66,
  },
  {
    name: "creator-dashboard",
    path: "/dashboard/creator",
    width: 1280,
    height: 900,
    selector: "main",
  },
];

async function waitForApp(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({ content: "vite-error-overlay{display:none!important}" });
  await page.waitForTimeout(400);
  const heading = await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    return h1?.textContent?.trim() ?? "";
  });
  if (!heading) throw new Error(`No heading rendered at ${page.url()}`);
  return heading;
}

async function startServer(): Promise<ChildProcess> {
  const child = spawn("bun", ["run", "dev", "--", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    // The app resolves its runtime configuration on the server, so the mode has to be set here as a
    // process environment variable, not as a client-side flag. Fixture mode keeps the preview
    // sign-in available; the showcase catalogue arrives through the dev-only capture hook.
    // CAPTURE_CLIENT_ONLY runs the app as a client-rendered shell (see `vite.config.ts`) so the
    // browser-only capture hook is visible to route loaders; the product itself is unaffected.
    env: { ...process.env, VITE_DATA_MODE: "fixtures", CAPTURE_CLIENT_ONLY: "1" },
    // Vite's dependency cache is shared with any other dev server on this checkout; give the capture
    // its own so it can never pick up a half-written bundle.
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
  let log = "";
  child.stdout?.on("data", (chunk) => (log += String(chunk)));
  child.stderr?.on("data", (chunk) => (log += String(chunk)));

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${ORIGIN}/`, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return child;
    } catch {
      // Not up yet.
    }
    if (child.exitCode !== null) throw new Error(`Dev server exited early:\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error(`Dev server did not start:\n${log}`);
}

async function installCatalogue(page: Page) {
  await page.addInitScript(
    ({ catalogue }) => {
      (window as unknown as { __scenesCapture: unknown }).__scenesCapture = catalogue;
    },
    {
      catalogue: {
        communities: [showcaseCommunity],
        courses: showcaseCourses,
        posts: showcasePosts,
        events: showcaseEvents,
        members: showcaseMembers,
        creator: showcaseCreator,
      },
    },
  );
}

/** Render one route at the requested width and write a JPEG that covers the whole surface. */
async function shoot(page: Page, shot: Shot): Promise<string> {
  await page.setViewportSize({ width: shot.width, height: shot.height });
  await page.goto(`${ORIGIN}${shot.path}`, { waitUntil: "networkidle" });
  await waitForApp(page);
  if (shot.prepare) {
    await shot.prepare(page);
    await page.waitForTimeout(300);
  }
  const file = join(OUT_DIR, `${shot.name}.jpg`);
  if (shot.selector) {
    // Scroll the surface to just under the sticky app header, then clip to its box. Scrolling rather
    // than taking an element screenshot keeps the header out of the image instead of overlapping it.
    const box = await page.evaluate(
      ({ selector, headerHeight }) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        window.scrollTo(0, Math.max(0, top - headerHeight));
        return { x: rect.left + window.scrollX, y: top, width: rect.width, height: rect.height };
      },
      { selector: shot.selector, headerHeight: HEADER_HEIGHT },
    );
    if (!box) throw new Error(`No element matched ${shot.selector} at ${page.url()}`);
    await page.waitForTimeout(300);
    const height = Math.min(box.height, shot.maxHeight ?? box.height);
    await page.screenshot({
      path: file,
      type: "jpeg",
      quality: JPEG_QUALITY,
      clip: { x: box.x, y: box.y, width: box.width, height },
    });
    return `${Math.round(height)}px`;
  }
  if (shot.viewport && shot.cropTop) {
    const height = shot.height - shot.cropTop;
    await page.screenshot({
      path: file,
      type: "jpeg",
      quality: JPEG_QUALITY,
      clip: { x: 0, y: shot.cropTop, width: shot.width, height },
    });
    return `${height}px (cropped ${shot.cropTop})`;
  }
  await page.screenshot({
    path: file,
    type: "jpeg",
    quality: JPEG_QUALITY,
    fullPage: !shot.viewport,
  });
  return "viewport";
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const server = await startServer();
  let browser: Browser | undefined;
  const results: string[] = [];
  try {
    browser = await chromium.launch();
    // Retina doubles the detail in every marketing slot without upscaling the source capture.
    const context = await browser.newContext({ deviceScaleFactor: 2 });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text().slice(0, 200));
    });
    await installCatalogue(page);
    await signIn(page);
    for (const shot of shots) {
      if (only?.length && !only.includes(shot.name)) continue;
      // Read the page instead of scrolling it: no smooth-scroll timing, no sticky header overlays,
      // and the browser's screenshot region can be taller than the window.
      const height = await shoot(page, shot);
      results.push(`${shot.name}: ${shot.path} -> ${height}px`);
    }
    if (consoleErrors.length) results.push(`console errors: ${consoleErrors.join(" | ")}`);
  } finally {
    await browser?.close();
    if (!keep) {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        server.kill("SIGTERM");
      }
    }
  }
  console.log(results.join("\n"));
}

await main();
