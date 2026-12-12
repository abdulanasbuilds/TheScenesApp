#!/usr/bin/env bun
/**
 * Vendor the avatars used by the marketing screenshots.
 *
 * Downloading them once and serving them from `public/media/notionists/` keeps the captures
 * deterministic and stops the public pages from depending on a third-party avatar API at runtime.
 *
 * Source: DiceBear `notionists` by Zoish — CC0 1.0 public-domain dedication. License verified on
 * https://www.dicebear.com/licenses/ on 2026-11-13. CC0 needs no attribution; it is recorded here
 * anyway so the provenance of these files is never a guess.
 *
 * Usage: `bun scripts/fetch-showcase-avatars.ts`
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { showcaseMembers } from "../src/data/showcase-capture";

const OUT_DIR = join(dirname(import.meta.dir), "public", "media", "notionists");
const API = "https://api.dicebear.com/9.x/notionists/png?size=128&backgroundColor=transparent";

await mkdir(OUT_DIR, { recursive: true });

const people = ["Lina Mensah", "Kwame Boateng", ...showcaseMembers.map((member) => member.name)];
const fileFor = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, "-")}.png`;

for (const name of new Set(people)) {
  const response = await fetch(`${API}&seed=${encodeURIComponent(name)}`);
  if (!response.ok) throw new Error(`Avatar for ${name} failed: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await writeFile(join(OUT_DIR, fileFor(name)), bytes);
  console.log(`${fileFor(name)} ${bytes.length} bytes`);
}
