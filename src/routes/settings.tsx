import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Bell,
  Camera,
  Check,
  Download,
  ImagePlus,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  TriangleAlert,
  Trophy,
  UserRound,
} from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import {
  Avatar,
  Badge,
  Button,
  buttonClass,
  Card,
  EmptyState,
  Field,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toggle,
} from "@/components/ui";
import {
  changeAccountPassword,
  exportAccountData,
  getAccountSession,
  requestAccountEmailChange,
  signOutAllOtherSessions,
} from "@/features/auth/account.functions";
import type { AccountDataExport } from "@/features/auth/contracts";
import {
  getCurrentViewer,
  updateOwnProfile,
  uploadOwnProfileImage,
} from "@/features/auth/auth.functions";
import {
  ACCEPTED_IMAGE_ACCEPT,
  readImageFile,
  validateImageFile,
} from "@/features/shared/image-upload";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@/features/notifications/contracts";
import {
  getBrowserPushStatus,
  registerBrowserPushSubscription,
  revokeBrowserPushSubscription,
} from "@/features/notifications/push.functions";
import type { BrowserPushStatus } from "@/features/notifications/push-contracts";
import {
  getNotificationPreferences as readNotificationPreferences,
  updateNotificationPreferences as saveNotificationPreferences,
} from "@/features/notifications/notifications.functions";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { formatDate, relativeTime } from "@/lib/utils";
import { useApp, useToast } from "@/store/app-store";

export const Route = createFileRoute("/settings")({
  loader: async () => {
    if ((await resolveRuntimeDataMode()) === "fixtures") return { session: null };
    const result = await getCurrentViewer({ data: undefined });
    if (!result.ok || !result.data) {
      throw redirect({
        to: "/login",
        search: { confirmation: undefined, reset: undefined, next: "/settings" },
      });
    }
    const session = await getAccountSession({ data: undefined });
    return { session: session.ok ? session.data : null };
  },
  head: () => ({ meta: [{ title: "Settings — The Scenes" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const router = useRouter();
  const { session } = Route.useLoaderData();
  const { currentMember, user, signOut, dataMode } = useApp();
  const { toast } = useToast();
  const [tab, setTab] = useState("profile");

  // Participation is only surfaced when the member genuinely has non-default progress. A fresh
  // account starts at Level 1 with 0 points (see `currentMember` in src/store/app-store.tsx), which
  // is not earned participation, so the card stays hidden rather than showing a fabricated 0/0.
  const participationPoints = currentMember?.points ?? 0;
  const participationLevel = currentMember?.level ?? 1;
  const showParticipation =
    Boolean(currentMember) && (participationPoints > 0 || participationLevel > 1);

  const [profile, setProfile] = useState({
    name: currentMember?.name ?? "",
    handle: currentMember?.handle ?? "",
    headline: currentMember?.headline ?? "",
    location: currentMember?.location ?? "",
    bio: currentMember?.bio ?? "",
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(currentMember?.avatarUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(currentMember?.coverUrl ?? null);
  const [imageBusy, setImageBusy] = useState<"avatar" | "cover" | null>(null);

  const [email, setEmail] = useState(user?.email ?? "");
  const [emailError, setEmailError] = useState("");
  const [emailPending, setEmailPending] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportSummary, setExportSummary] = useState<AccountDataExport | null>(null);

  const updateProfile = (field: keyof typeof profile, value: string) => {
    setProfile((current) => ({ ...current, [field]: value }));
    setProfileSaved(false);
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (profile.name.trim().length < 2) next.name = "Use at least 2 characters.";
    if (dataMode === "fixtures" && !/^[a-z0-9_]{3,20}$/.test(profile.handle.trim()))
      next.handle = "Use 3–20 lowercase letters, numbers or underscores.";
    if (profile.headline.trim().length < 10) next.headline = "Add at least 10 characters.";
    if (profile.bio.trim().length < 40)
      next.bio = "Add at least 40 characters so people know what you do.";
    if (profile.location.trim().length < 2) next.location = "Add a city or region.";
    setProfileErrors(next);
    if (Object.keys(next).length) return;
    if (dataMode !== "fixtures") {
      const result = await updateOwnProfile({
        data: {
          displayName: profile.name,
          headline: profile.headline.trim() || null,
          bio: profile.bio.trim() || null,
          location: profile.location.trim() || null,
        },
      });
      if (!result.ok) {
        setProfileErrors({ form: result.error.message });
        return;
      }
      await router.invalidate();
      setProfileSaved(true);
      toast("Profile saved", "Your connected profile was updated.");
      return;
    }
    setProfileSaved(true);
    toast("Profile saved", "Your profile is saved for this preview.");
  };

  const changeProfileImage = async (kind: "avatar" | "cover", file: File) => {
    if (dataMode === "fixtures") {
      toast("Preview only", "Image uploads work in the connected app.");
      return;
    }
    const problem = validateImageFile(file);
    if (problem) {
      toast("Choose a different image", problem);
      return;
    }
    setImageBusy(kind);
    try {
      const payload = await readImageFile(file);
      const result = await uploadOwnProfileImage({ data: { kind, ...payload } });
      if (!result.ok) {
        toast("Upload failed", result.error.message);
        return;
      }
      if (kind === "avatar") setAvatarUrl(result.data.profile.avatarUrl);
      else setCoverUrl(result.data.profile.coverUrl);
      await router.invalidate();
      toast(kind === "avatar" ? "Photo updated" : "Cover updated", "Your image is live.");
    } catch (error) {
      toast("Upload failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setImageBusy(null);
    }
  };

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError("");
    setEmailPending("");
    if (dataMode === "fixtures") {
      toast("Preview only", "No email is changed in the preview session.");
      return;
    }
    setEmailBusy(true);
    const result = await requestAccountEmailChange({ data: { email } });
    setEmailBusy(false);
    if (!result.ok) {
      setEmailError(result.error.message);
      return;
    }
    setEmailPending(result.data.pendingEmail);
    toast(
      "Confirm your new address",
      "We sent a confirmation link to the new address. Your current email stays active until it is confirmed.",
    );
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!currentPassword) next.current = "Enter your current password.";
    if (newPassword.length < 8) next.next = "Use at least 8 characters.";
    if (newPassword === currentPassword) next.next = "Choose a different password.";
    if (confirmPassword !== newPassword) next.confirm = "Passwords do not match.";
    setPasswordErrors(next);
    if (Object.keys(next).length) return;
    setPasswordSaved(false);
    if (dataMode === "fixtures") {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Preview only", "No credential is stored or transmitted in the preview session.");
      return;
    }
    setPasswordBusy(true);
    const result = await changeAccountPassword({
      data: { currentPassword, newPassword },
    });
    setPasswordBusy(false);
    if (!result.ok) {
      setPasswordErrors({ form: result.error.message });
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordSaved(true);
    toast(
      "Password changed",
      result.data.sessionRevocation === "confirmed"
        ? "Other devices were signed out. This browser stays signed in."
        : "Your password changed, but other devices could not be confirmed as signed out.",
    );
  };

  const downloadExport = async () => {
    if (exporting) return;
    setExporting(true);
    const result = await exportAccountData({ data: undefined });
    setExporting(false);
    if (!result.ok) {
      toast("Export unavailable", result.error.message);
      return;
    }
    setExportSummary(result.data);
    const blob = new Blob([JSON.stringify(result.data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `the-scenes-account-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast("Export downloaded", "The file contains only records tied to your account.");
  };

  const signOutEverywhere = async () => {
    const result = await signOutAllOtherSessions({ data: undefined });
    if (!result.ok) {
      toast("Could not sign out everywhere", result.error.message);
      return;
    }
    await signOut().catch(() => undefined);
    await router.invalidate();
    toast("Signed out everywhere", "All sessions for this account were revoked.");
    await router.navigate({ href: "/login" });
  };

  return (
    <MemberShell active="settings">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Account
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Settings
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Your profile, security and notification choices.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="profile">Profile</TabsTrigger>
              <TabsTrigger value="account">Account</TabsTrigger>
              <TabsTrigger value="notifications">Notifications</TabsTrigger>
              <TabsTrigger value="danger">Danger zone</TabsTrigger>
            </TabsList>

            <TabsContent value="profile">
              <Card className="mt-4 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <UserRound className="h-4 w-4 text-indigo-700" />
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Public profile
                  </h2>
                  {profileSaved ? (
                    <Badge tone="green">
                      <Check className="h-3 w-3" /> Saved
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  This is what members see in the directory and on your posts.
                </p>

                <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <Avatar
                      name={profile.name || "Member"}
                      size={56}
                      src={avatarUrl ?? undefined}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">
                        {profile.name || "Your name"}
                      </p>
                      <p className="text-xs text-slate-500">@{profile.handle || "handle"}</p>
                    </div>
                    {dataMode === "fixtures" ? (
                      <p className="text-xs text-slate-500">
                        Image uploads are available in the connected app.
                      </p>
                    ) : (
                      <label
                        className={buttonClass("secondary", "sm", imageBusy ? "opacity-60" : "")}
                        aria-disabled={imageBusy !== null}
                      >
                        {imageBusy === "avatar" ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="h-4 w-4" aria-hidden="true" />
                        )}
                        Change photo
                        <input
                          type="file"
                          accept={ACCEPTED_IMAGE_ACCEPT}
                          className="sr-only"
                          disabled={imageBusy !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void changeProfileImage("avatar", file);
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {dataMode !== "fixtures" ? (
                    <div className="border-t border-slate-200 pt-4">
                      <p className="text-xs font-semibold text-slate-700">Cover image</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Shown as a banner on your public profile.
                      </p>
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt="Your cover"
                          className="mt-2 h-24 w-full rounded-lg object-cover"
                        />
                      ) : null}
                      <label
                        className={buttonClass(
                          "secondary",
                          "sm",
                          `mt-2 ${imageBusy ? "opacity-60" : ""}`,
                        )}
                        aria-disabled={imageBusy !== null}
                      >
                        {imageBusy === "cover" ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                        )}
                        {coverUrl ? "Replace cover" : "Add cover"}
                        <input
                          type="file"
                          accept={ACCEPTED_IMAGE_ACCEPT}
                          className="sr-only"
                          disabled={imageBusy !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void changeProfileImage("cover", file);
                          }}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>

                <form onSubmit={saveProfile} className="mt-5 space-y-4" noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Display name"
                      htmlFor="profile-name"
                      error={profileErrors.name}
                      required
                    >
                      <Input
                        id="profile-name"
                        value={profile.name}
                        onChange={(event) => updateProfile("name", event.target.value)}
                        invalid={Boolean(profileErrors.name)}
                      />
                    </Field>
                    <Field
                      label="Handle"
                      htmlFor="profile-handle"
                      hint={
                        dataMode === "fixtures"
                          ? "Lowercase letters, numbers and underscores."
                          : "Your registered handle cannot be changed."
                      }
                      error={profileErrors.handle}
                      required
                    >
                      <Input
                        id="profile-handle"
                        value={profile.handle}
                        readOnly={dataMode !== "fixtures"}
                        onChange={(event) => updateProfile("handle", event.target.value)}
                        invalid={Boolean(profileErrors.handle)}
                      />
                    </Field>
                  </div>
                  <Field
                    label="Headline"
                    htmlFor="profile-headline"
                    error={profileErrors.headline}
                    required
                  >
                    <Input
                      id="profile-headline"
                      value={profile.headline}
                      onChange={(event) => updateProfile("headline", event.target.value)}
                      invalid={Boolean(profileErrors.headline)}
                    />
                  </Field>
                  <Field
                    label="Location"
                    htmlFor="profile-location"
                    error={profileErrors.location}
                    required
                  >
                    <Input
                      id="profile-location"
                      value={profile.location}
                      onChange={(event) => updateProfile("location", event.target.value)}
                      invalid={Boolean(profileErrors.location)}
                    />
                  </Field>
                  <Field label="About you" htmlFor="profile-bio" error={profileErrors.bio} required>
                    <Textarea
                      id="profile-bio"
                      value={profile.bio}
                      onChange={(event) => updateProfile("bio", event.target.value)}
                      className="min-h-28"
                      invalid={Boolean(profileErrors.bio)}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    <p className="text-xs text-slate-500">
                      {dataMode === "fixtures"
                        ? "Changes reset when this preview reloads."
                        : "Profile changes persist in your account."}
                    </p>
                    <Button type="submit">
                      <Save className="h-4 w-4" /> Save profile
                    </Button>
                  </div>
                  {profileErrors.form ? (
                    <p role="alert" className="text-sm font-medium text-red-600">
                      {profileErrors.form}
                    </p>
                  ) : null}
                </form>
              </Card>
            </TabsContent>

            <TabsContent value="account">
              <div className="mt-4 space-y-4">
                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-indigo-700" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">
                      Email address
                    </h2>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {dataMode === "fixtures"
                      ? "Used for sign-in and account messages. The preview does not change or send email."
                      : "Changing your email sends a confirmation link to the new address. Your current address stays active until you confirm."}
                  </p>
                  <form onSubmit={saveEmail} className="mt-4 space-y-4" noValidate>
                    <Field label="Email" htmlFor="account-email" error={emailError} required>
                      <Input
                        id="account-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        readOnly={dataMode === "fixtures"}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          setEmailPending("");
                          if (emailError) setEmailError("");
                        }}
                        invalid={Boolean(emailError)}
                      />
                    </Field>
                    {emailPending ? (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
                        Confirmation sent to <strong>{emailPending}</strong>. Open the link in that
                        inbox to finish the change.
                      </p>
                    ) : null}
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={emailBusy || dataMode === "fixtures"}
                      >
                        {emailBusy ? "Sending…" : "Change email"}
                      </Button>
                    </div>
                  </form>
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-indigo-700" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">Password</h2>
                    {passwordSaved ? (
                      <Badge tone="green">
                        <Check className="h-3 w-3" /> Changed
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {dataMode === "fixtures"
                      ? "The preview checks the form but does not store or transmit a password."
                      : "Enter your current password, then choose a new one. Other devices are signed out after the change."}
                  </p>
                  <form onSubmit={savePassword} className="mt-4 space-y-4" noValidate>
                    <Field
                      label="Current password"
                      htmlFor="current-password"
                      error={passwordErrors.current}
                      required
                    >
                      <Input
                        id="current-password"
                        type="password"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        invalid={Boolean(passwordErrors.current)}
                      />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="New password"
                        htmlFor="new-password"
                        hint="At least 8 characters."
                        error={passwordErrors.next}
                        required
                      >
                        <Input
                          id="new-password"
                          type="password"
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          invalid={Boolean(passwordErrors.next)}
                        />
                      </Field>
                      <Field
                        label="Confirm password"
                        htmlFor="confirm-password"
                        error={passwordErrors.confirm}
                        required
                      >
                        <Input
                          id="confirm-password"
                          type="password"
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          invalid={Boolean(passwordErrors.confirm)}
                        />
                      </Field>
                    </div>
                    {passwordErrors.form ? (
                      <p role="alert" className="text-sm font-medium text-red-600">
                        {passwordErrors.form}
                      </p>
                    ) : null}
                    <div className="flex justify-end">
                      <Button type="submit" variant="secondary" disabled={passwordBusy}>
                        <LockKeyhole className="h-4 w-4" />
                        {passwordBusy ? "Updating…" : "Update password"}
                      </Button>
                    </div>
                  </form>
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">Sessions</h2>
                  </div>
                  <dl className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-3">
                    <SessionFact label="Account" value={session?.email ?? user?.email ?? "—"} />
                    <SessionFact
                      label="Account created"
                      value={session?.joinedAt ? formatDate(session.joinedAt) : "—"}
                    />
                    <SessionFact
                      label="Last sign-in"
                      value={session?.lastSignInAt ? relativeTime(session.lastSignInAt) : "—"}
                    />
                  </dl>
                  <p className="mt-3 text-xs leading-5 text-slate-500">
                    {dataMode === "fixtures"
                      ? "This is a local preview session."
                      : "Signing out everywhere revokes refresh sessions for this account on all devices."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void (async () => {
                          await signOut();
                          await router.invalidate();
                          toast("Signed out", "This browser session was cleared.");
                          await router.navigate({ href: "/login" });
                        })()
                      }
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={dataMode === "fixtures"}
                      onClick={() => void signOutEverywhere()}
                    >
                      <LogOut className="h-4 w-4" /> Sign out everywhere
                    </Button>
                  </div>
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Download className="h-4 w-4 text-indigo-700" />
                      <h2 className="font-display text-lg font-extrabold text-slate-900">
                        Your data
                      </h2>
                    </div>
                    <Badge tone="outline">JSON</Badge>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Download a copy of your profile, memberships, learning progress, notifications
                    and notification preferences. The export is built on the server for your account
                    only.
                  </p>
                  {exportSummary ? (
                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                      Last export contained {exportSummary.memberships.length} community
                      memberships, {exportSummary.enrolments.length} enrolments,{" "}
                      {exportSummary.lessonCompletions.length} completed lessons and{" "}
                      {exportSummary.notifications.length} notifications.
                    </p>
                  ) : null}
                  <div className="mt-4 flex justify-end">
                    <Button
                      variant="secondary"
                      disabled={exporting || dataMode === "fixtures"}
                      onClick={() => void downloadExport()}
                    >
                      <Download className="h-4 w-4" />
                      {exporting ? "Preparing…" : "Download my data"}
                    </Button>
                  </div>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="notifications">
              {dataMode === "fixtures" ? (
                <Card className="mt-4 p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-indigo-700" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">
                      What reaches you
                    </h2>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Notification preferences are stored on a real account. This preview has no real
                    account, so there is nothing to save.
                  </p>
                </Card>
              ) : (
                <ConnectedNotificationPreferences />
              )}
            </TabsContent>

            <TabsContent value="danger">
              <Card className="mt-4 border-rose-200 p-5 sm:p-6">
                <div className="flex items-center gap-2 text-rose-700">
                  <TriangleAlert className="h-4 w-4" />
                  <h2 className="font-display text-lg font-extrabold">Danger zone</h2>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Account deactivation and deletion are not available in the product yet. They need
                  identity re-verification, ownership rules for content, retention exceptions and an
                  audit trail, so no button pretends to do it.
                </p>
                <a
                  href="/help"
                  className="mt-4 inline-flex h-9 items-center rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Contact support
                </a>
              </Card>
            </TabsContent>
          </Tabs>

          <aside className="space-y-4">
            <Card className="p-4">
              <div className="flex flex-col items-center text-center">
                <Avatar name={profile.name || "Member"} size={64} />
                <p className="mt-3 text-sm font-bold text-slate-900">{profile.name || "Member"}</p>
                <p className="text-xs text-slate-500">@{profile.handle || "handle"}</p>
                <p className="mt-2 text-xs leading-5 text-slate-600">{profile.headline}</p>
              </div>
              <dl className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="truncate font-semibold text-slate-900">{user?.email ?? "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Joined</dt>
                  <dd className="font-semibold text-slate-900">
                    {session?.joinedAt ? formatDate(session.joinedAt) : "Not recorded"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="font-semibold text-slate-900">{profile.location || "—"}</dd>
                </div>
              </dl>
            </Card>

            {showParticipation ? (
              <Card className="p-4">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-indigo-700" />
                  <h2 className="text-sm font-bold text-slate-900">Your participation</h2>
                </div>
                <dl className="mt-3 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Level</dt>
                    <dd className="font-semibold text-slate-900">Level {participationLevel}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Points</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">
                      {participationPoints.toLocaleString()}
                    </dd>
                  </div>
                </dl>
              </Card>
            ) : null}

            <Card className="p-4">
              <h2 className="text-sm font-bold text-slate-900">Need help?</h2>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                Find answers about accounts, learning and creator tools in the help centre.
              </p>
              <a
                href="/help"
                className="mt-3 inline-flex text-xs font-bold text-indigo-700 hover:text-indigo-900"
              >
                Open the help centre
              </a>
            </Card>
          </aside>
        </div>
      </div>
    </MemberShell>
  );
}

function SessionFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-bold tracking-[0.1em] text-slate-500 uppercase">{label}</dt>
      <dd className="mt-1 truncate text-sm font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

/* --------------------------------------------------- connected notifications */

const PREFERENCE_FIELDS = [
  "inAppLearning",
  "inAppCommunity",
  "inAppProduct",
  "emailLearning",
  "emailCommunity",
  "emailProduct",
  "pushLearning",
  "pushCommunity",
  "pushProduct",
] as const satisfies readonly (keyof NotificationPreferences)[];

const CATEGORY_ROWS = [
  {
    key: "learning",
    label: "Learning",
    description: "Enrolment and lesson progress on courses you take.",
  },
  {
    key: "community",
    label: "Community",
    description: "Joining a community and activity in the spaces you belong to.",
  },
  {
    key: "product",
    label: "Product and marketplace",
    description: "Occasional changes to resources you saved or bought.",
  },
] as const;

type PreferencesStatus = "loading" | "ready" | "error";

function preferencesEqual(a: NotificationPreferences, b: NotificationPreferences): boolean {
  return PREFERENCE_FIELDS.every((field) => a[field] === b[field]);
}

function ConnectedNotificationPreferences() {
  const router = useRouter();
  const { toast } = useToast();
  const [status, setStatus] = useState<PreferencesStatus>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [preferences, setPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [saved, setSaved] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    setErrorMessage("");
    const result = await readNotificationPreferences({ data: undefined });
    if (!result.ok) {
      setStatus("error");
      setErrorMessage(result.error.message);
      return;
    }
    setPreferences(result.data);
    setSaved(result.data);
    setStatus("ready");
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const dirty = !preferencesEqual(preferences, saved);

  const setField = (field: keyof NotificationPreferences, value: boolean) => {
    setPreferences((current) => ({ ...current, [field]: value }));
  };

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    const result = await saveNotificationPreferences({ data: preferences });
    setSaving(false);
    if (!result.ok) {
      toast("Could not save preferences", result.error.message);
      return;
    }
    setPreferences(result.data);
    setSaved(result.data);
    toast("Preferences saved", "Your notification choices were stored on your account.");
    await router.invalidate();
  };

  return (
    <Card className="mt-4 p-5 sm:p-6" aria-busy={status === "loading"}>
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-indigo-700" />
        <h2 className="font-display text-lg font-extrabold text-slate-900">What reaches you</h2>
        <Badge tone="green">Connected preferences</Badge>
      </div>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        Account and security notices are always delivered in-app and cannot be turned off.
        Everything else is your choice. Email and push delivery are not active yet, so those
        switches store your preference for launch.
      </p>

      {status === "loading" ? (
        <div className="mt-4 space-y-3" role="status" aria-live="polite">
          <span className="sr-only">Loading notification preferences</span>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex animate-pulse items-center justify-between gap-4 py-3">
              <span className="space-y-2">
                <span className="block h-3.5 w-40 rounded bg-slate-200" />
                <span className="block h-3 w-64 rounded bg-slate-100" />
              </span>
              <span className="h-6 w-11 rounded-full bg-slate-200" />
            </div>
          ))}
        </div>
      ) : status === "error" ? (
        <EmptyState
          type="error"
          icon={<TriangleAlert className="h-5 w-5" />}
          title="Preferences are unavailable"
          description={errorMessage}
          helperText="Your other settings are unaffected."
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          <div className="mt-4 divide-y divide-slate-100 border-b border-slate-200">
            <div className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Account and security notices</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  Sign-in, password and security messages are always delivered in-app and cannot be
                  turned off.
                </p>
              </div>
              <Badge tone="green">Always on</Badge>
            </div>
          </div>

          <ChannelPreferencesGroup
            title="In-app"
            description="Shown in the bell menu and the notifications page."
            channel="inApp"
            preferences={preferences}
            onChange={setField}
          />
          <ChannelPreferencesGroup
            title="Email"
            description="Routine activity stays in-app. Email is reserved for essential account operations."
            channel="email"
            preferences={preferences}
            onChange={setField}
          />
          <ChannelPreferencesGroup
            title="Push"
            description="Choose which activity may appear as an optional browser alert. In-app notifications remain on."
            channel="push"
            preferences={preferences}
            onChange={setField}
          />
          <BrowserPushSubscriptionControl />

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-500">
              {dirty ? "You have unsaved changes." : "All changes saved."}
            </p>
            <Button disabled={!dirty || saving} onClick={() => void save()}>
              <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save preferences"}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

type BrowserPermission = NotificationPermission | "unsupported";

function decodeVapidPublicKey(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

function BrowserPushSubscriptionControl() {
  const { toast } = useToast();
  const [permission, setPermission] = useState<BrowserPermission>("default");
  const [status, setStatus] = useState<BrowserPushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  const readStatus = useCallback(async () => {
    setLoadError("");
    const supported =
      typeof window !== "undefined" &&
      window.isSecureContext &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    if (!supported) setPermission("unsupported");
    else setPermission(Notification.permission);

    let subscription: PushSubscription | null = null;
    if (supported) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        subscription = (await registration?.pushManager.getSubscription()) ?? null;
      } catch {
        // The in-app notification centre remains available if this browser cannot inspect its worker.
      }
    }

    const result = await getBrowserPushStatus({
      data: { endpoint: subscription?.endpoint ?? null },
    });
    if (!result.ok) {
      setLoadError(result.error.message);
      return;
    }
    setStatus(result.data);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void readStatus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [readStatus]);

  const enable = async () => {
    if (busy || !status?.enabled || permission === "unsupported") return;
    setBusy(true);
    try {
      // This API is called directly from the button gesture; the page never prompts on load.
      const granted = await Notification.requestPermission();
      setPermission(granted);
      if (granted !== "granted") {
        if (granted === "denied") {
          toast(
            "Browser alerts are blocked",
            "Change notification permission in this browser’s site settings.",
          );
        }
        return;
      }

      const publicKey = status.publicKey;
      if (!publicKey) throw new Error("Browser alerts are not configured yet.");
      let ready = await navigator.serviceWorker.getRegistration();
      if (!ready) {
        if (!import.meta.env.PROD)
          throw new Error("The app service worker is unavailable in this preview.");
        ready = await navigator.serviceWorker.ready;
      }
      let subscription = await ready.pushManager.getSubscription();
      let createdHere = false;
      if (!subscription) {
        subscription = await ready.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidPublicKey(publicKey),
        });
        createdHere = true;
      }
      const json = subscription.toJSON();
      if (!json.keys?.p256dh || !json.keys.auth) {
        if (createdHere) await subscription.unsubscribe();
        throw new Error("This browser returned an incomplete push subscription.");
      }
      const saved = await registerBrowserPushSubscription({
        data: {
          endpoint: subscription.endpoint,
          expirationTime: subscription.expirationTime,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        },
      });
      if (!saved.ok) {
        if (createdHere) await subscription.unsubscribe();
        toast("Could not enable browser alerts", saved.error.message);
        return;
      }
      setStatus(saved.data);
      toast(
        "Browser alerts enabled",
        "Your in-app notification centre remains saved for when you return online.",
      );
    } catch {
      toast(
        "Could not enable browser alerts",
        "Please try again. Your in-app notifications are unaffected.",
      );
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = (await registration?.pushManager.getSubscription()) ?? null;
      if (!subscription) {
        await readStatus();
        return;
      }
      const revoked = await revokeBrowserPushSubscription({
        data: { endpoint: subscription.endpoint },
      });
      if (!revoked.ok) {
        toast("Could not turn off browser alerts", revoked.error.message);
        return;
      }
      await subscription.unsubscribe().catch(() => false);
      setStatus(revoked.data);
      toast(
        "Browser alerts turned off",
        "Delivery is stopped for this account on this browser. Your in-app notification centre is unchanged.",
      );
    } catch {
      toast(
        "Could not turn off browser alerts",
        "Please try again. Your in-app notifications are unaffected.",
      );
    } finally {
      setBusy(false);
    }
  };

  const stateLabel =
    !status && !loadError
      ? "Checking browser support…"
      : permission === "unsupported"
        ? "Unavailable in this browser"
        : permission === "denied"
          ? "Permission blocked in browser settings"
          : status?.activeForThisBrowser
            ? "Enabled for this browser"
            : status?.activeCount
              ? `Enabled on ${status.activeCount} other device${status.activeCount === 1 ? "" : "s"}`
              : "Off";

  return (
    <section
      className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
      aria-busy={!status && !loadError}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-sm font-semibold text-slate-900">Browser alerts</h3>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            Optional alerts can appear when The Scenes is closed. We ask for browser permission only
            when you choose Enable. Push delivery never replaces the saved in-app notification
            centre.
          </p>
          <p className="mt-2 text-xs font-medium text-slate-700" role="status">
            Status: {stateLabel}
          </p>
          {status && !status.enabled ? (
            <p className="mt-1 text-xs text-slate-500">
              Browser delivery is not configured here. Your in-app notifications continue to work.
            </p>
          ) : null}
          {loadError ? <p className="mt-1 text-xs text-rose-700">{loadError}</p> : null}
        </div>
        <div className="flex shrink-0 gap-2">
          {status?.activeForThisBrowser ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void disable()}>
              {busy ? "Updating…" : "Turn off on this browser"}
            </Button>
          ) : (permission === "default" || permission === "granted") && status?.enabled ? (
            <Button size="sm" disabled={busy} onClick={() => void enable()}>
              {busy ? "Enabling…" : "Enable browser alerts"}
            </Button>
          ) : null}
          {loadError ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void readStatus()}>
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function ChannelPreferencesGroup({
  title,
  description,
  channel,
  preferences,
  onChange,
}: {
  title: string;
  description: string;
  channel: "inApp" | "email" | "push";
  preferences: NotificationPreferences;
  onChange: (field: keyof NotificationPreferences, value: boolean) => void;
}) {
  const channelDescription =
    channel === "inApp" ? "in-app" : channel === "email" ? "email" : "push";
  return (
    <fieldset className="mt-4">
      <legend className="text-[11px] font-bold tracking-[0.14em] text-slate-500 uppercase">
        {title}
      </legend>
      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>
      <div className="mt-2 divide-y divide-slate-100">
        {CATEGORY_ROWS.map((row) => {
          const field = `${channel}${capitalize(row.key)}` as keyof NotificationPreferences;
          const id = `notify-${channel}-${row.key}`;
          return (
            <Toggle
              key={field}
              id={id}
              checked={preferences[field]}
              onChange={(value) => onChange(field, value)}
              label={`${row.label} ${channelDescription}`}
              description={row.description}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
