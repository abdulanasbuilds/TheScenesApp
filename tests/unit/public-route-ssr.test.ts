import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(path.resolve(here, "../..", relative), "utf8").replaceAll("\r\n", "\n");

const CATALOGUE_LOADER = read("src/features/learning/catalog-loader.ts");

describe("catalogue loader SSR safety", () => {
  test("is a normal async loader, not a client-only function", () => {
    // A `createClientOnlyFn` wrapper throws during the initial SSR request, which made every
    // catalogue-backed route (communities, /c/*, categories, creators) return 500.
    expect(CATALOGUE_LOADER).not.toContain("import { createClientOnlyFn }");
    expect(CATALOGUE_LOADER).not.toMatch(/=\s*createClientOnlyFn\s*\(/);
    expect(CATALOGUE_LOADER).toContain("export async function loadCatalogForRoute");
  });

  test("keeps the browser-only capture branch guarded by a window check", () => {
    expect(CATALOGUE_LOADER).toContain('typeof window === "undefined"');
    expect(CATALOGUE_LOADER).toContain("__scenesCapture");
  });

  test("no other route loader helper is marked client-only", () => {
    const helpers = [
      "src/features/learning/catalog-loader.ts",
      "src/features/shared/runtime-mode.ts",
      "src/features/community/community.functions.ts",
      "src/features/events/events.functions.ts",
    ];
    for (const helper of helpers) {
      expect(read(helper)).not.toContain("import { createClientOnlyFn }");
    }
  });
});
