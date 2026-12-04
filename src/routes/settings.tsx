import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Bell,
  Check,
  FileDown,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  Save,
  Settings2,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ComingSoonBadge,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toggle,
  buttonClass,
} from "@/components/ui";
import { getCurrentViewer, updateOwnProfile } from "@/features/auth/auth.functions";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@/features/notifications/contracts";
import {
  getNotificationPreferences as readNotificationPreferences,
  updateNotificationPreferences as saveNotificationPreferences,
} from "@/features/notifications/notifications.functions";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import {
  IntegrationHealthCard,
  type IntegrationsReportData,
} from "@/features/shared/integration-health-card";
import { getIntegrationsHealth } from "@/features/shared/setup.functions";
import { formatCompact, formatDate } from "@/lib/utils";
import { useApp, useToast } from "@/store/app-store";

export const Route = createFileRoute("/settings")({
  loader: async () => {
    if ((await resolveRuntimeDataMode()) === "fixtures") return { integrations: null };
    const result = await getCurrentViewer({ data: undefined });
    if (!result.ok || !result.data) {
      throw redirect({
        to: "/login",
        search: { confirmation: undefined, reset: undefined, next: "/settings" },
      });
    }
    const health = await getIntegrationsHealth({ data: undefined });
    return { integrations: health.ok ? (health.data as IntegrationsReportData) : null };
  },
  head: () => ({ meta: [{ title: "Settings — The Scenes" }] }),
  component: SettingsPage,
});

type DangerMode = "deactivate" | "delete" | null;

function SettingsPage() {
  const router = useRouter();
  const { integrations } = Route.useLoaderData();
  const { currentMember, user, signOut, dataMode } = useApp();
  const { toast } = useToast();
  const [tab, setTab] = useState("profile");

  const [profile, setProfile] = useState({
    name: currentMember?.name ?? "",
    handle: currentMember?.handle ?? "",
    headline: currentMember?.headline ?? "",
    location: currentMember?.location ?? "",
    bio: currentMember?.bio ?? "",
    expertise: "",
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);

  const [email, setEmail] = useState(user?.email ?? "");
  const [emailError, setEmailError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});

  const [notifications, setNotifications] = useState({
    digest: true,
    replies: true,
    events: true,
    creator: false,
    product: false,
    push: false,
  });
  const [privacy, setPrivacy] = useState({
    publicProfile: true,
    showOnline: true,
    allowDms: false,
    searchIndex: true,
  });
  const [activityVisibility, setActivityVisibility] = useState("communities");

  const [dangerMode, setDangerMode] = useState<DangerMode>(null);
  const [dangerText, setDangerText] = useState("");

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

  const saveEmail = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError("");
    toast("Email changes are coming soon", "Your current email is unchanged.");
  };

  const savePassword = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!currentPassword) next.current = "Enter your current password.";
    if (newPassword.length < 8) next.next = "Use at least 8 characters.";
    if (confirmPassword !== newPassword) next.confirm = "Passwords do not match.";
    setPasswordErrors(next);
    if (Object.keys(next).length) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast(
      "Password unchanged",
      dataMode === "fixtures"
        ? "Preview session. No credential was stored."
        : "In-app password changes are coming soon. Use the recovery link on the sign-in page to reset your password.",
    );
  };

  const closeDanger = () => {
    setDangerMode(null);
    setDangerText("");
  };

  return (
    <MemberShell active="settings">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                  Account
                </p>
                <Badge tone={dataMode === "fixtures" ? "amber" : "green"}>
                  {dataMode === "fixtures"
                    ? "Preview build"
                    : dataMode === "supabase-staging" || dataMode === "supabase-production"
                      ? dataMode === "supabase-production"
                        ? "Production connected"
                        : "Pre-production connected"
                      : "Connected local proof"}
                </Badge>
              </div>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Settings
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Your profile, security preferences and notification choices.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="profile">Profile</TabsTrigger>
              <TabsTrigger value="account">Account</TabsTrigger>
              <TabsTrigger value="notifications">Notifications</TabsTrigger>
              <TabsTrigger value="privacy">Privacy</TabsTrigger>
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

                <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <Avatar name={profile.name || "Member"} size={56} online />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900">
                      {profile.name || "Your name"}
                    </p>
                    <p className="text-xs text-slate-500">@{profile.handle || "handle"}</p>
                  </div>
                  <Badge tone="outline">Avatar uploads coming soon</Badge>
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
                  <div className="grid gap-4 sm:grid-cols-2">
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
                    <Field
                      label="Skills"
                      htmlFor="profile-expertise"
                      hint="Comma-separated. Used for directory search."
                    >
                      <Input
                        id="profile-expertise"
                        value={profile.expertise}
                        onChange={(event) => updateProfile("expertise", event.target.value)}
                      />
                    </Field>
                  </div>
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
                        : "Profile changes persist in the connected environment."}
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
                {integrations ? <IntegrationHealthCard report={integrations} /> : null}
                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-indigo-700" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">
                      Email address
                    </h2>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {dataMode === "supabase-staging" || dataMode === "supabase-production"
                      ? "Used for sign-in and confirmation. Email changes are coming soon."
                      : "Used for sign-in and important account messages. Verification email is coming soon."}
                  </p>
                  <form onSubmit={saveEmail} className="mt-4 space-y-4" noValidate>
                    <Field label="Email" htmlFor="account-email" error={emailError} required>
                      <Input
                        id="account-email"
                        type="email"
                        value={email}
                        readOnly={dataMode !== "fixtures"}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          if (emailError) setEmailError("");
                        }}
                        invalid={Boolean(emailError)}
                      />
                    </Field>
                    {dataMode === "fixtures" ? (
                      <div className="flex justify-end">
                        <Button type="submit" variant="secondary">
                          Update email
                        </Button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">Email changes are coming soon.</p>
                    )}
                  </form>
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-indigo-700" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">Password</h2>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {dataMode === "fixtures"
                      ? "Password changes are coming soon. These fields are checked for format only."
                      : "Password changes are coming soon, once secure recovery and transactional email are connected."}
                  </p>
                  {dataMode === "fixtures" ? (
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
                      <div className="flex justify-end">
                        <Button type="submit" variant="secondary">
                          <LockKeyhole className="h-4 w-4" /> Update password
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">Session</h2>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">This browser session</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {dataMode === "fixtures"
                          ? "Demo session · saved for this preview"
                          : dataMode === "supabase-staging" || dataMode === "supabase-production"
                            ? dataMode === "supabase-production"
                              ? "Verified account session"
                              : "Verified pre-production session"
                            : "Verified isolated local session"}
                      </p>
                    </div>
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
                  </div>
                </Card>

                <Card className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileDown className="h-4 w-4 text-indigo-700" />
                      <h2 className="font-display text-lg font-extrabold text-slate-900">
                        Your data
                      </h2>
                    </div>
                    <ComingSoonBadge>Coming soon</ComingSoonBadge>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    A downloadable export of your profile, posts, courses and activity is not
                    available yet. Nothing is generated, stored or emailed when you open this page.
                  </p>
                  <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">
                    A real export needs a server-side inventory of every record tied to your account
                    and an access check, so one member can never download another member’s data.
                    That work is planned, not connected.
                  </p>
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
                    <Badge tone="amber">Delivery coming soon</Badge>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    These switches save your preference. Email and push delivery are coming soon.
                  </p>
                  <div className="mt-4 divide-y divide-slate-100">
                    <Toggle
                      id="notify-digest"
                      checked={notifications.digest}
                      onChange={(value) => setNotifications({ ...notifications, digest: value })}
                      label="Weekly learning digest"
                      description="A short summary of new lessons and posts from your communities."
                    />
                    <Toggle
                      id="notify-replies"
                      checked={notifications.replies}
                      onChange={(value) => setNotifications({ ...notifications, replies: value })}
                      label="Replies and mentions"
                      description="When someone responds to your post or mentions your handle."
                    />
                    <Toggle
                      id="notify-events"
                      checked={notifications.events}
                      onChange={(value) => setNotifications({ ...notifications, events: value })}
                      label="Event reminders"
                      description="A reminder before sessions you confirmed."
                    />
                    <Toggle
                      id="notify-creator"
                      checked={notifications.creator}
                      onChange={(value) => setNotifications({ ...notifications, creator: value })}
                      label="Creator announcements"
                      description="Updates from the teachers and communities you follow."
                    />
                    <Toggle
                      id="notify-product"
                      checked={notifications.product}
                      onChange={(value) => setNotifications({ ...notifications, product: value })}
                      label="Product and marketplace updates"
                      description="Occasional changes to resources you saved or bought."
                    />
                    <Toggle
                      id="notify-push"
                      checked={notifications.push}
                      onChange={(value) => {
                        setNotifications({ ...notifications, push: value });
                        if (value) {
                          toast(
                            "Push permission was not requested",
                            "Browser notification permission belongs to a later phase.",
                          );
                        }
                      }}
                      label="Browser push notifications"
                      description="Requires explicit browser permission. Not requested in this preview."
                    />
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    <p className="text-xs text-slate-500">
                      Preferences are saved for this preview.
                    </p>
                    <Button
                      onClick={() =>
                        toast(
                          "Notification preferences saved",
                          "Email and push delivery are coming soon.",
                        )
                      }
                    >
                      <Save className="h-4 w-4" /> Save preferences
                    </Button>
                  </div>
                </Card>
              ) : (
                <ConnectedNotificationPreferences />
              )}
            </TabsContent>

            <TabsContent value="privacy">
              <Card className="mt-4 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Visibility and contact
                  </h2>
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  These controls describe the intended product policy. Enforcement is coming soon.
                </p>
                <div className="mt-4 divide-y divide-slate-100">
                  <Toggle
                    id="privacy-public"
                    checked={privacy.publicProfile}
                    onChange={(value) => setPrivacy({ ...privacy, publicProfile: value })}
                    label="Public member profile"
                    description="Let people outside your communities view your profile."
                  />
                  <Toggle
                    id="privacy-online"
                    checked={privacy.showOnline}
                    onChange={(value) => setPrivacy({ ...privacy, showOnline: value })}
                    label="Show when I am online"
                    description="Display a presence dot in the directory and posts."
                  />
                  <Toggle
                    id="privacy-dms"
                    checked={privacy.allowDms}
                    onChange={(value) => setPrivacy({ ...privacy, allowDms: value })}
                    label="Allow direct messages"
                    description="Direct messages are coming soon. This preference is saved for launch."
                  />
                  <Toggle
                    id="privacy-search"
                    checked={privacy.searchIndex}
                    onChange={(value) => setPrivacy({ ...privacy, searchIndex: value })}
                    label="Appear in member search"
                    description="Allow members of your communities to find you by skill and name."
                  />
                </div>
                <div className="mt-5 max-w-sm">
                  <Field label="Who can see your learning activity" htmlFor="privacy-activity">
                    <Select
                      id="privacy-activity"
                      value={activityVisibility}
                      onChange={(event) => setActivityVisibility(event.target.value)}
                    >
                      <option value="communities">Members of my communities</option>
                      <option value="signed-in">Anyone signed in</option>
                      <option value="private">Only me</option>
                    </Select>
                  </Field>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                  <p className="text-xs text-slate-500">
                    {dataMode === "fixtures"
                      ? "Preferences are saved for this preview."
                      : "These preferences are not saved yet. Account-wide enforcement is coming soon."}
                  </p>
                  <Button
                    onClick={() =>
                      toast("Privacy preferences saved", "Account-wide enforcement is coming soon.")
                    }
                  >
                    <Save className="h-4 w-4" /> Save privacy
                  </Button>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="danger">
              <Card className="mt-4 border-rose-200 p-5 sm:p-6">
                <div className="flex items-center gap-2 text-rose-700">
                  <TriangleAlert className="h-4 w-4" />
                  <h2 className="font-display text-lg font-extrabold">Danger zone</h2>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Deactivation and deletion are coming soon. Both actions will need authorization,
                  audit logging, retention rules and a recovery path.
                </p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                    <p className="text-sm font-bold text-rose-950">Deactivate account</p>
                    <p className="mt-1 text-xs leading-5 text-rose-900">
                      Hide the profile and stop sign-in without deleting content.
                    </p>
                    <Button
                      variant="secondary"
                      className="mt-3 border-rose-300 text-rose-800 hover:bg-rose-100"
                      onClick={() => setDangerMode("deactivate")}
                    >
                      Deactivate
                    </Button>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-white p-4">
                    <p className="text-sm font-bold text-rose-950">Delete account data</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      Permanently remove the account and owned content.
                    </p>
                    <Button
                      variant="secondary"
                      className="mt-3 border-rose-300 text-rose-800 hover:bg-rose-100"
                      onClick={() => setDangerMode("delete")}
                    >
                      Delete data
                    </Button>
                  </div>
                </div>
                <p className="mt-4 rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
                  These buttons open an explanation. They never claim a destructive action
                  succeeded.
                </p>
              </Card>
            </TabsContent>
          </Tabs>

          <aside className="space-y-4">
            <Card className="p-4">
              <div className="flex flex-col items-center text-center">
                <Avatar name={profile.name || "Member"} size={64} online />
                <p className="mt-3 text-sm font-bold text-slate-900">{profile.name || "Member"}</p>
                <p className="text-xs text-slate-500">@{profile.handle || "handle"}</p>
                <p className="mt-2 text-xs leading-5 text-slate-600">{profile.headline}</p>
              </div>
              <dl className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Points</dt>
                  <dd className="font-semibold text-slate-900">
                    {formatCompact(currentMember?.points ?? 0)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Level</dt>
                  <dd className="font-semibold text-slate-900">{currentMember?.level ?? 1}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Joined</dt>
                  <dd className="font-semibold text-slate-900">
                    {currentMember?.joined ? formatDate(currentMember.joined) : "Not recorded"}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Settings2 className="h-4 w-4 text-indigo-700" /> Account boundary
              </h2>
              <ul className="mt-3 space-y-2 text-xs leading-5 text-slate-600">
                {dataMode === "fixtures" ? (
                  <>
                    <li>• Profile edits stay in browser memory</li>
                    <li>• Sign-in is a local demo session</li>
                    <li>• No password is stored or transmitted</li>
                    <li>• No verification email is sent</li>
                  </>
                ) : (
                  <>
                    <li>• Profile edits are saved to your account</li>
                    <li>• Sign-in uses a verified account session</li>
                    <li>• Passwords are handled by the authentication provider</li>
                    <li>• Verification and recovery email are handled server-side</li>
                  </>
                )}
              </ul>
              <a href="/help#status" className={buttonClass("secondary", "sm", "mt-3 w-full")}>
                View service status
              </a>
            </Card>
          </aside>
        </div>
      </div>

      <Modal
        open={Boolean(dangerMode)}
        onOpenChange={(open) => (!open ? closeDanger() : undefined)}
        title={dangerMode === "delete" ? "Delete account data?" : "Deactivate account?"}
        description="No account is deleted or deactivated in this release."
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={closeDanger}>
              Cancel
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800"
              disabled={dangerText !== profile.handle}
              onClick={() => {
                const mode = dangerMode;
                closeDanger();
                toast(
                  mode === "delete" ? "No data was deleted" : "No account was deactivated",
                  "Account deletion and deactivation are coming soon.",
                );
              }}
            >
              <TriangleAlert className="h-4 w-4" />
              {dangerMode === "delete" ? "Deletion coming soon" : "Deactivation coming soon"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-950">
            {dangerMode === "delete"
              ? "Account deletion will need identity re-verification, ownership rules for posts and files, retention exceptions and an audit trail. That work is coming soon."
              : "Account deactivation will need session revocation, sign-in blocking and a clear policy for public content. That work is coming soon."}
          </div>
          <Field label={`Type “${profile.handle}” to confirm`} htmlFor="danger-confirm">
            <Input
              id="danger-confirm"
              value={dangerText}
              onChange={(event) => setDangerText(event.target.value)}
              placeholder={profile.handle}
            />
          </Field>
        </div>
      </Modal>
    </MemberShell>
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
        Everything else is your choice. Email and push delivery are coming soon, so those switches
        store your preference for launch.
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
            description="Coming soon. Your choice is saved for launch."
            channel="email"
            preferences={preferences}
            onChange={setField}
          />
          <ChannelPreferencesGroup
            title="Push"
            description="Coming soon. Browser permission arrives with notifications."
            channel="push"
            preferences={preferences}
            onChange={setField}
          />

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
