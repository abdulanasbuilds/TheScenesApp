#!/usr/bin/env bun
/// <reference lib="dom" />
/**
 * Generates the cover artwork used by the demo community and its courses.
 *
 * The site needs cover images the way any community platform does: a wide, branded wall that reads
 * at card size. Real creators upload their own; the demo records need something that looks designed
 * rather than a stock photo, so this renders one poster system in two variants (a portrait wall for a
 * community, a numbered wall for a course) at 1600x900 and writes JPEGs into public/media.
 *
 * Everything here is original artwork plus the vendored DiceBear portrait. Run with:
 *   bun scripts/make-showcase-covers.ts
 */
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const OUT = "public/media";

type Kicker = { line1: string; line2: string };

type CommunityCover = {
  file: string;
  kind: "community";
  hue: number;
  kicker: string;
  title: string;
  footer: string;
  portrait: string;
};

type CourseCover = {
  file: string;
  kind: "course";
  hue: number;
  kicker: string;
  title: string;
  footer: string;
  index: string;
};

type Cover = CommunityCover | CourseCover;

const covers: Cover[] = [
  {
    file: "studio-practice-cover.jpg",
    kind: "community",
    hue: 246,
    kicker: "Design · community",
    title: "Studio Practice",
    footer: "Hosted by Lina Mensah · Accra",
    portrait: "public/media/notionists/lina-mensah.png",
  },
  {
    file: "course-layout-cover.jpg",
    kind: "course",
    hue: 246,
    kicker: "Course · Beginner",
    title: "Layout, honesty, hierarchy",
    footer: "Studio Practice",
    index: "01",
  },
  {
    file: "course-critique-cover.jpg",
    kind: "course",
    hue: 288,
    kicker: "Course · Intermediate",
    title: "Critique that helps",
    footer: "Studio Practice",
    index: "02",
  },
  {
    file: "course-systems-cover.jpg",
    kind: "course",
    hue: 196,
    kicker: "Course · Advanced",
    title: "Design systems in practice",
    footer: "Studio Practice",
    index: "03",
  },
];

function markup(cover: Cover, portraitData: string): string {
  const deep = `hsl(${cover.hue} 52% 19%)`;
  const mid = `hsl(${cover.hue} 58% 32%)`;
  const accent = `hsl(${cover.hue} 78% 62%)`;
  const portrait =
    cover.kind === "community"
      ? `<div class="portrait"><img src="${portraitData}" alt="" /></div>`
      : `<div class="badge"><span class="ring"></span><span class="num">${cover.index}</span></div>`;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      @page { margin: 0 }
      * { box-sizing: border-box; margin: 0; padding: 0 }
      html, body { width: 1600px; height: 900px; overflow: hidden }
      body {
        font-family: "Inter Tight", "Inter", "Segoe UI", system-ui, sans-serif;
        background: ${deep};
        color: #fff;
      }
      .cover { position: relative; width: 1600px; height: 900px; overflow: hidden }
      .wash {
        position: absolute; inset: 0;
        background:
          radial-gradient(900px 700px at 88% 12%, ${mid} 0%, transparent 62%),
          radial-gradient(700px 700px at 6% 96%, hsl(${cover.hue} 60% 26%) 0%, transparent 60%);
      }
      .grid {
        position: absolute; inset: 0;
        background-image: linear-gradient(to right, rgba(255,255,255,.06) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(255,255,255,.06) 1px, transparent 1px);
        background-size: 100px 100px;
        mask-image: linear-gradient(to bottom right, black, transparent 72%);
      }
      .copy { position: absolute; left: 96px; top: 96px; right: 720px; height: 708px; display: flex; flex-direction: column }
      .kicker {
        font-size: 22px; font-weight: 600; letter-spacing: .22em; text-transform: uppercase;
        color: rgba(255,255,255,.66);
      }
      h1 {
        margin-top: auto; font-size: 122px; line-height: .96; font-weight: 800;
        letter-spacing: -.03em; text-wrap: balance;
      }
      .footer {
        margin-top: 40px; padding-top: 26px; border-top: 1px solid rgba(255,255,255,.22);
        font-size: 25px; font-weight: 500; color: rgba(255,255,255,.78);
      }
      .portrait {
        position: absolute; right: 96px; bottom: 90px; width: 528px; height: 528px;
        border-radius: 999px; overflow: hidden;
        background: ${accent};
        box-shadow: 0 0 0 1px rgba(255,255,255,.25) inset, 0 40px 90px -40px rgba(0,0,0,.65);
      }
      .portrait::after {
        content: ""; position: absolute; inset: 0; border-radius: 999px;
        background: radial-gradient(120% 90% at 70% 0%, rgba(255,255,255,.35), transparent 60%);
      }
      .portrait img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 12% }
      .badge {
        position: absolute; right: 128px; top: 244px; width: 412px; height: 412px;
        border-radius: 999px; background: ${accent};
        display: grid; place-items: center;
        box-shadow: 0 40px 90px -50px rgba(0,0,0,.8);
      }
      .ring {
        position: absolute; inset: -34px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.28);
      }
      .num {
        font-size: 186px; line-height: 1; font-weight: 800; letter-spacing: -.05em; color: #fff;
      }
    </style>
  </head>
  <body>
    <div class="cover">
      <div class="wash"></div>
      <div class="grid"></div>
      ${portrait}
      <div class="copy">
        <p class="kicker">${cover.kicker}</p>
        <h1>${cover.title}</h1>
        <p class="footer">${cover.footer}</p>
      </div>
    </div>
  </body>
</html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 2,
});

for (const cover of covers) {
  const portraitData =
    cover.kind === "community"
      ? `data:image/png;base64,${(await readFile(cover.portrait)).toString("base64")}`
      : "";
  await page.setContent(markup(cover, portraitData), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot({
    type: "jpeg",
    quality: 86,
    clip: { x: 0, y: 0, width: 1600, height: 900 },
  });
  await writeFile(`${OUT}/${cover.file}`, shot);
  console.log(`${cover.file} -> ${Math.round(shot.byteLength / 1024)} KB`);
}

await browser.close();
