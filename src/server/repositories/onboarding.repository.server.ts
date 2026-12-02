import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  persistedOnboardingSchema,
  type PersistedOnboarding,
  type SaveOnboardingInput,
} from "../../features/onboarding/schemas";

type RpcValue = Readonly<{ ok: boolean; code?: string; onboarding?: unknown }>;

function parseOnboarding(value: unknown): PersistedOnboarding | null {
  if (value === null || value === undefined) return null;
  const parsed = persistedOnboardingSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function unwrap(value: Json | null): RpcValue {
  return (value ?? { ok: false, code: "unavailable" }) as unknown as RpcValue;
}

export type OnboardingRpcResult = Readonly<{
  ok: boolean;
  code?: string;
  onboarding: PersistedOnboarding | null;
}>;

export class OnboardingRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async get(): Promise<OnboardingRpcResult> {
    const { data, error } = await this.client.rpc("get_my_onboarding");
    if (error) throw error;
    const value = unwrap(data);
    return {
      ok: value.ok,
      ...(value.code === undefined ? {} : { code: value.code }),
      onboarding: parseOnboarding(value.onboarding),
    };
  }

  async save(input: SaveOnboardingInput, requestId: string): Promise<OnboardingRpcResult> {
    const { data, error } = await this.client.rpc("save_my_onboarding", {
      p_role: input.role,
      p_focus_areas: input.focusAreas,
      p_avatar_hue: input.avatarHue,
      p_first_course_id: input.firstCourseId,
      p_current_step: input.currentStep,
      p_completed: input.completed,
      p_request_id: requestId,
    });
    if (error) throw error;
    const value = unwrap(data);
    return {
      ok: value.ok,
      ...(value.code === undefined ? {} : { code: value.code }),
      onboarding: parseOnboarding(value.onboarding),
    };
  }
}
