import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";
import type { PublicProfile } from "../../features/auth/contracts";

export type ProfileUpdate = Readonly<{
  displayName: string;
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
}>;

export type ProfileImageColumn = "avatar_url" | "cover_url";

const PROFILE_COLUMNS = "id, handle, display_name, headline, bio, location, avatar_url, cover_url";

function toPublicProfile(data: {
  id: string;
  handle: string;
  display_name: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  cover_url: string | null;
}): PublicProfile {
  return {
    id: data.id,
    handle: data.handle,
    displayName: data.display_name,
    headline: data.headline,
    bio: data.bio,
    location: data.location,
    avatarUrl: data.avatar_url,
    coverUrl: data.cover_url,
  };
}

export function buildProfileUpdate(input: ProfileUpdate) {
  return {
    display_name: input.displayName,
    ...(input.headline !== undefined ? { headline: input.headline } : {}),
    ...(input.bio !== undefined ? { bio: input.bio } : {}),
    ...(input.location !== undefined ? { location: input.location } : {}),
  };
}

export class ProfileRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async findPublicProfile(userId: string): Promise<PublicProfile | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return toPublicProfile(data);
  }

  async updateOwnProfile(userId: string, input: ProfileUpdate): Promise<PublicProfile> {
    const { data, error } = await this.client
      .from("profiles")
      .update(buildProfileUpdate(input))
      .eq("id", userId)
      .select(PROFILE_COLUMNS)
      .single();
    if (error) throw error;
    return toPublicProfile(data);
  }

  /**
   * Set or clear one profile image column. The client column grant plus the `profiles_update_own`
   * policy keep this pinned to the caller's own active row.
   */
  async updateOwnImage(
    userId: string,
    column: ProfileImageColumn,
    url: string | null,
  ): Promise<PublicProfile> {
    const patch = column === "avatar_url" ? { avatar_url: url } : { cover_url: url };
    const { data, error } = await this.client
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select(PROFILE_COLUMNS)
      .single();
    if (error) throw error;
    return toPublicProfile(data);
  }
}
