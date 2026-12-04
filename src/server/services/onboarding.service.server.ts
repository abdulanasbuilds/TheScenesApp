import "@tanstack/react-start/server-only";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { OnboardingRepository } from "../repositories/onboarding.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import type { PersistedOnboarding, SaveOnboardingInput } from "../../features/onboarding/schemas";

/**
 * Onboarding persistence service. Connected mode stores onboarding as account state through a
 * caller-bound command; the fixture/local store remains browser-local and never reaches this path.
 */

export type OnboardingState = PersistedOnboarding | null;

export async function getOnboardingState(): Promise<OnboardingState> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) return null;
  const repo = new OnboardingRepository(createRequestSupabaseClient());
  const result = await repo.get();
  if (!result.ok) {
    if (result.code === "not_authenticated") return null;
    throw new PublicAppError("UNAVAILABLE", "Could not load your onboarding progress.");
  }
  return result.onboarding;
}

export async function saveOnboardingState(
  input: SaveOnboardingInput,
  requestId: string,
): Promise<OnboardingState> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to save your setup.");
  assertRateLimit(
    await consumeRateLimit("onboarding-save", principal.userId),
    "Please wait a moment before saving again.",
  );
  const repo = new OnboardingRepository(createRequestSupabaseClient());
  const result = await repo.save(input, requestId);
  if (!result.ok) {
    if (result.code === "not_authenticated") {
      throw new PublicAppError("UNAUTHENTICATED", "Sign in to save your setup.");
    }
    throw new PublicAppError("UNAVAILABLE", "Could not save your setup. Please try again.");
  }
  return result.onboarding;
}
