import {
  categories as fixtureCategories,
  communities as fixtureCommunities,
  courses as fixtureCourses,
} from "../../data/seed";
import type { Community, Course } from "../../data/types";
import { resolveRuntimeDataMode } from "../shared/runtime-mode";
import { adaptConnectedCatalog } from "./catalog-adapter";
import { getConnectedCatalog } from "./learning.functions";

/**
 * Catalogue supplied by the marketing screenshot capture (`scripts/capture-marketing-shots.ts`).
 *
 * Only a dev-mode brief installs this on `window`, and only before the app renders; nothing in the
 * product ever assigns it, so a normal build and a visitor's browser take the branch below.
 */
type CaptureCatalogue = Readonly<{
  communities: Community[];
  courses: Course[];
  posts: unknown[];
  events: unknown[];
  members: unknown[];
}>;

function captureCatalogue(): CaptureCatalogue | undefined {
  if (!import.meta.env.DEV || typeof window === "undefined") return undefined;
  return (window as unknown as { __scenesCapture?: CaptureCatalogue }).__scenesCapture;
}

const loadCatalog = async () => {
  const mode = await resolveRuntimeDataMode();
  if (mode === "fixtures") {
    return {
      categories: fixtureCategories,
      communities: fixtureCommunities,
      courses: fixtureCourses,
    };
  }
  const result = await getConnectedCatalog({ data: {} });
  if (!result.ok) throw new Error(result.error.message);
  return adaptConnectedCatalog(result.data);
};

/**
 * Load the catalogue for a route loader.
 *
 * The runtime mode comes from the server so a Cloudflare deployment is configured from the hosting
 * dashboard, not from a build-time constant. In `fixtures` mode the deterministic seed catalogue is
 * returned; in a connected mode the server catalogue is fetched and adapted.
 *
 * The marketing screenshot capture (`scripts/capture-marketing-shots.ts`) installs its own catalogue
 * on `window`; `captureCatalogue()` already returns `undefined` outside a browser, so this function is
 * safe to await during SSR. It must NOT be wrapped in `createClientOnlyFn`: route loaders run on the
 * server for the initial document request, and a client-only wrapper makes every catalogue-backed
 * route fail SSR with "createClientOnlyFn() functions can only be called on the client".
 */
export async function loadCatalogForRoute(): ReturnType<typeof loadCatalog> {
  const capture = captureCatalogue();
  if (capture) return { categories: fixtureCategories, ...capture };
  return loadCatalog();
}
