import { z } from "zod";

export const publicProfileSchema = z.object({
  id: z.string().uuid(),
  handle: z.string(),
  displayName: z.string(),
  headline: z.string().nullable(),
  bio: z.string().nullable(),
  location: z.string().nullable(),
  /** Absolute public URL of the member's avatar image, or null when they use initials. */
  avatarUrl: z.string().nullable(),
  /** Absolute public URL of the member's cover image, or null. */
  coverUrl: z.string().nullable(),
});

export type PublicProfile = z.infer<typeof publicProfileSchema>;

export type ViewerDTO = PublicProfile &
  Readonly<{
    accountEmail: string;
    joinedCommunities: readonly Readonly<{
      id: string;
      slug: string;
      name: string;
      accentHue: number;
    }>[];
  }>;

/**
 * Recovery acknowledgements are deliberately account-agnostic. `delivery` describes the mode, not
 * whether an account exists: fixtures never send, connected modes only report that Auth accepted the
 * request. It is never a delivery claim.
 */
export const passwordRecoveryAcknowledgementSchema = z.object({
  acknowledged: z.literal(true),
  delivery: z.enum(["requested", "not-configured"]),
});

export type PasswordRecoveryAcknowledgement = z.infer<typeof passwordRecoveryAcknowledgementSchema>;

export const recoverySessionStatusSchema = z.object({
  status: z.enum(["ready", "invalid", "unsupported"]),
});

export type RecoverySessionStatus = z.infer<typeof recoverySessionStatusSchema>;

export const recoveredPasswordStatusSchema = z.object({
  status: z.literal("updated"),
  sessionRevocation: z.enum(["confirmed", "unconfirmed"]),
});

export type RecoveredPasswordStatus = z.infer<typeof recoveredPasswordStatusSchema>;

/** Result of an authenticated password change. */
export type AccountPasswordChanged = Readonly<{
  changed: true;
  sessionRevocation: "confirmed" | "unconfirmed";
}>;

/** Result of a requested email change. The address is not active until the link is confirmed. */
export type AccountEmailChangeRequested = Readonly<{
  changed: true;
  confirmationRequired: true;
  pendingEmail: string;
}>;

/** Current-session facts the settings page may display. No tokens or provider identifiers. */
export type AccountSessionSummary = Readonly<{
  email: string;
  joinedAt: string | null;
  lastSignInAt: string | null;
  provider: string | null;
}>;

/**
 * A server-built export of the caller's own records. The export is assembled through row-level
 * security so it can never include another member's data.
 */
export type AccountDataExport = Readonly<{
  generatedAt: string;
  account: Readonly<{ id: string; email: string; joinedAt: string | null }>;
  profile: Readonly<{
    displayName: string;
    handle: string;
    headline: string | null;
    bio: string | null;
    location: string | null;
    createdAt: string;
    updatedAt: string;
  }> | null;
  memberships: ReadonlyArray<{
    communityId: string;
    communityName: string;
    communitySlug: string;
    role: string;
    status: string;
    joinedAt: string | null;
  }>;
  enrolments: ReadonlyArray<{
    courseId: string;
    courseTitle: string;
    courseSlug: string;
    status: string;
    enrolledAt: string;
  }>;
  lessonCompletions: ReadonlyArray<{
    lessonId: string;
    lessonTitle: string;
    completedAt: string;
  }>;
  notifications: ReadonlyArray<{
    title: string;
    body: string;
    type: string;
    createdAt: string;
    readAt: string | null;
  }>;
  notificationPreferences: Readonly<Record<string, boolean>> | null;
}>;

/** Client-safe projection of the account-email setup checker. Names and state only, never values. */
export type AuthEmailSetupView = Readonly<{
  provider: string;
  vendor: string;
  configurationOwner: string;
  state: "not-configured" | "requires-hosted-verification";
  dataMode: string;
  redirectPaths: readonly string[];
  checks: readonly Readonly<{ name: string; state: string }>[];
  notes: readonly string[];
}>;
