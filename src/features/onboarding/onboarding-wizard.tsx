import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { usePostHog } from "@posthog/react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Circle,
  Clapperboard,
  Code,
  Compass,
  GraduationCap,
  MessageSquareText,
  Palette,
  Sparkles,
  Users,
} from "lucide-react";
import { Brand } from "@/components/layout/public-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ComingSoonBadge,
  Field,
  Input,
  Progress,
} from "@/components/ui";
import { updateOwnProfile } from "@/features/auth/auth.functions";
import { useApp, useToast } from "@/store/app-store";
import { cn } from "@/lib/utils";
import {
  AVATAR_HUES,
  FOCUS_AREAS,
  ROLE_OPTIONS,
  courseIsFreeToStart,
  focusAreaLabels,
  firstLessonHref,
  recommendedCourses,
  type OnboardingProfile,
  type OnboardingRole,
} from "./contracts";
import { saveOnboardingState } from "./onboarding.functions";
import { saveOnboardingProfile } from "./profile-store";

/**
 * First-run onboarding for The Scenes.
 *
 * Shape (five short steps, top progress bar):
 *   1. Goal        — who you are here (large single-choice icon tiles)
 *   2. Interests   — what you want to learn (multi-select icon tiles from the catalogue taxonomy)
 *   3. Profile     — display name, handle and generated avatar
 *   4. Where you work — optional platform preference; connections are labelled coming soon
 *   5. First step  — one recommended free course (learner) or the creator workspace checklist
 *
 * Steps 1–4 are presentation only. The finish path is unchanged: it saves the same profile fields
 * through the same server functions and keeps fixture mode working. The platform preference on step
 * four is ephemeral UI state; it is never sent to the server and never triggers a network call.
 */

const STEP_GOAL = 1;
const STEP_INTERESTS = 2;
const STEP_PROFILE = 3;
const STEP_CREATE = 4;
const STEP_FIRST = 5;

const STEP_LABELS = [
  "Your goal",
  "What to learn",
  "Your profile",
  "Where you create",
  "First step",
] as const;
const TOTAL_STEPS = STEP_LABELS.length;

/**
 * Places a member may already publish or work. These are preferences only — nothing is connected
 * and no account is accessed; the step is explicitly labelled "coming soon".
 */
const CREATE_PLATFORMS = [
  "YouTube",
  "Instagram",
  "TikTok",
  "Skool",
  "Circle",
  "Kajabi",
  "Notion",
  "Other",
] as const;

function hueGradient(hue: number) {
  return `linear-gradient(140deg, hsl(${hue} 46% 42%), hsl(${(hue + 38) % 360} 54% 30%))`;
}

/** Icon tile for a catalogue category slug, with a neutral fallback. */
function interestIcon(slug: string) {
  switch (slug) {
    case "ai-automation":
      return Bot;
    case "design":
      return Palette;
    case "web-product":
      return Code;
    case "business-freelancing":
      return Briefcase;
    case "content-media":
      return Clapperboard;
    case "data-analytics":
      return BarChart3;
    case "career-learning":
      return GraduationCap;
    default:
      return Compass;
  }
}

/** Rough, honest time estimate for the header. Never presented as exact. */
function timeLeftLabel(step: number): string {
  const remaining = TOTAL_STEPS - step;
  if (remaining <= 0) return "Almost done";
  const minutes = Math.max(1, Math.ceil((remaining * 20) / 60));
  return `~${minutes} min left`;
}

export function OnboardingWizard({ initialRole }: { initialRole: OnboardingRole }) {
  const router = useRouter();
  const {
    signInDemo,
    joinCommunity,
    currentMember,
    dataMode,
    categories,
    communities,
    courses,
    enroll,
  } = useApp();
  const { toast } = useToast();
  const posthog = usePostHog();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const advanceTimer = useRef<number | null>(null);

  const [step, setStep] = useState(STEP_GOAL);
  const [role, setRole] = useState<OnboardingRole>(initialRole);
  const [focusAreas, setFocusAreas] = useState<string[]>([]);
  const [name, setName] = useState(currentMember?.name ?? "");
  const [handle, setHandle] = useState(currentMember?.handle ?? "");
  const [avatarHue, setAvatarHue] = useState<number>(AVATAR_HUES[0]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [createPlatforms, setCreatePlatforms] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  useEffect(
    () => () => {
      if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
    },
    [],
  );

  /**
   * The interests step reads the live catalogue taxonomy (data-driven, expandable). When the
   * catalogue is empty — for example a connected session before the catalogue loads — it falls back
   * to the curated launch focus areas so the step is never blank.
   */
  const interests = useMemo(
    () =>
      categories.length
        ? categories.map((category) => ({
            id: category.slug,
            label: category.name,
            description: category.blurb,
          }))
        : FOCUS_AREAS.map((area) => ({
            id: area.id,
            label: area.label,
            description: area.description,
          })),
    [categories],
  );

  const recommendations = useMemo(
    () =>
      recommendedCourses(
        courses,
        focusAreas,
        (course) => courseIsFreeToStart(course, communities),
        3,
      ),
    [communities, courses, focusAreas],
  );
  const selectedCourse =
    recommendations.find((course) => course.id === selectedCourseId) ?? recommendations[0] ?? null;

  const toggleFocus = (id: string) =>
    setFocusAreas((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  const togglePlatform = (platform: string) =>
    setCreatePlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform],
    );

  const chooseRole = (value: OnboardingRole, viaPointer: boolean) => {
    setRole(value);
    // Single-choice auto-advance, mirroring the reference flow. Only pointer selections advance;
    // keyboard users move on with the explicit Continue button so focus is never taken away.
    if (viaPointer) {
      if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
      advanceTimer.current = window.setTimeout(() => {
        setStep((current) => (current === STEP_GOAL ? STEP_INTERESTS : current));
      }, 180);
    }
  };

  const next = () => {
    if (step === STEP_PROFILE && name.trim().length < 2) {
      setError("Add a display name with at least 2 characters.");
      return;
    }
    setError("");
    setStep((value) => Math.min(TOTAL_STEPS, value + 1));
  };

  const back = () => {
    setError("");
    setStep((value) => Math.max(STEP_GOAL, value - 1));
  };

  const finish = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setStep(STEP_PROFILE);
      setError("Add a display name with at least 2 characters.");
      return;
    }
    const profile: OnboardingProfile = {
      role,
      focusAreas,
      displayName: trimmed,
      avatarHue,
      firstCourseId: selectedCourse?.id ?? null,
      completedAt: new Date().toISOString(),
    };

    if (dataMode === "fixtures") {
      // Fixture/local mode keeps progress in the browser store; it is the persistence layer here.
      saveOnboardingProfile(profile);
      signInDemo();
      if (selectedCourse) {
        try {
          await joinCommunity(selectedCourse.communitySlug);
          await enroll(selectedCourse.id);
        } catch {
          // Preview state errors must never block the handoff to the home screen.
        }
      }
      toast(
        role === "creator" ? "Creator workspace ready" : "You're all set",
        role === "creator"
          ? "Your first-course checklist is waiting in the workspace."
          : selectedCourse
            ? `Your first course is ready: ${selectedCourse.title}.`
            : "Browse the catalogue to pick your first course.",
      );
      await router.navigate({ href: role === "creator" ? "/dashboard/creator" : "/home" });
      return;
    }

    setSubmitting(true);
    const result = await updateOwnProfile({ data: { displayName: trimmed } });
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error.message);
      return;
    }
    const onboarding = await saveOnboardingState({
      data: {
        role,
        focusAreas,
        avatarHue,
        firstCourseId: selectedCourse?.id ?? null,
        currentStep: TOTAL_STEPS,
        completed: true,
      },
    });
    setSubmitting(false);
    if (!onboarding.ok) {
      setError(onboarding.error.message);
      return;
    }
    // The connected server save is authoritative. Keep only a same-session in-memory mirror; do not
    // write onboarding state to browser storage in production.
    saveOnboardingProfile(profile, false);
    posthog?.capture("onboarding_completed", {
      role,
      focus_area_count: focusAreas.length,
      has_first_course: Boolean(selectedCourse),
    });
    await router.invalidate();
    toast(
      "Profile updated",
      role === "creator"
        ? "Your creator workspace is ready to open."
        : "Your first lessons are ready on your home page.",
    );
    await router.navigate({ href: role === "creator" ? "/dashboard/creator" : "/home" });
  };

  const focusLabel = focusAreaLabels(focusAreas).join(", ");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Progress
        value={(step / TOTAL_STEPS) * 100}
        label={`Onboarding step ${step} of ${TOTAL_STEPS}`}
      />
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Brand />
          <span className="text-xs font-semibold text-slate-500" aria-live="polite">
            Step {step} of {TOTAL_STEPS} · {timeLeftLabel(step)}
          </span>
        </div>
      </header>
      <main
        id="main-content"
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10"
      >
        <Stepper step={step} />
        <div key={step} className="mt-6 animate-[onboarding-step-in_160ms_ease-out]">
          {step === STEP_GOAL ? (
            <div>
              <div className="max-w-xl">
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                  Make The Scenes yours
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 focus:outline-none sm:text-4xl"
                >
                  What brings you here?
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Pick the one that fits. You can change it later.
                </p>
              </div>
              <fieldset className="mt-6">
                <legend className="sr-only">Your goal</legend>
                <div role="radiogroup" aria-label="Your goal" className="grid gap-3 sm:grid-cols-2">
                  {ROLE_OPTIONS.map((option) => {
                    const active = role === option.value;
                    const Icon = option.value === "learner" ? GraduationCap : MessageSquareText;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={(event) => chooseRole(option.value, event.detail > 0)}
                        className={cn(
                          "relative flex h-full flex-col rounded-xl border p-5 text-left transition-colors",
                          active
                            ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-200"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-12 w-12 items-center justify-center rounded-xl",
                            active ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600",
                          )}
                        >
                          <Icon className="h-6 w-6" aria-hidden="true" />
                        </span>
                        <span className="mt-4 block pr-7 text-base font-bold text-slate-900">
                          {option.title}
                        </span>
                        <span className="mt-1 block text-sm leading-6 text-slate-600">
                          {option.description}
                        </span>
                        {active ? (
                          <Check
                            className="absolute top-5 right-5 h-5 w-5 text-indigo-700"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          ) : null}

          {step === STEP_INTERESTS ? (
            <div>
              <div className="max-w-xl">
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                  Your interests
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 focus:outline-none sm:text-4xl"
                >
                  What do you want to learn?
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Pick any that fit. We use this to choose your first course.
                </p>
              </div>
              <fieldset className="mt-6">
                <legend className="sr-only">What do you want to learn?</legend>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {interests.map((interest) => {
                    const active = focusAreas.includes(interest.id);
                    const Icon = interestIcon(interest.id);
                    return (
                      <button
                        key={interest.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleFocus(interest.id)}
                        className={cn(
                          "relative flex h-full flex-col rounded-xl border p-4 text-left transition-colors",
                          active
                            ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-200"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-11 w-11 items-center justify-center rounded-lg",
                            active ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600",
                          )}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="mt-3 block pr-6 text-sm font-bold text-slate-900">
                          {interest.label}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-slate-600">
                          {interest.description}
                        </span>
                        {active ? (
                          <Check
                            className="absolute top-4 right-4 h-5 w-5 text-indigo-700"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <p className="mt-3 text-xs text-slate-500">
                {focusAreas.length
                  ? `${focusAreas.length} selected · free to change later`
                  : "No pressure — skip and we will start you with a popular free course."}
              </p>
            </div>
          ) : null}

          {step === STEP_PROFILE ? (
            <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)] md:items-start">
              <Card className="p-5 text-center">
                <div className="flex justify-center">
                  <Avatar name={name || "New member"} size={88} hue={avatarHue} />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  {name.trim() || "Your name"}
                </p>
                <p className="text-xs text-slate-500">@{handle || "handle"}</p>
                <fieldset className="mt-4">
                  <legend className="sr-only">Avatar tint</legend>
                  <div className="flex flex-wrap justify-center gap-2">
                    {AVATAR_HUES.map((hue, index) => {
                      const active = avatarHue === hue;
                      return (
                        <button
                          key={hue}
                          type="button"
                          aria-pressed={active}
                          aria-label={`Avatar tint ${index + 1}`}
                          onClick={() => setAvatarHue(hue)}
                          className={cn(
                            "h-8 w-8 rounded-full ring-offset-2 transition-shadow",
                            active
                              ? "ring-2 ring-slate-900"
                              : "ring-1 ring-slate-200 hover:ring-slate-400",
                          )}
                          style={{ background: hueGradient(hue) }}
                        />
                      );
                    })}
                  </div>
                </fieldset>
                <p className="mt-3 text-[11px] leading-4 text-slate-500">
                  Generated avatar. Photo upload activates when storage is connected.
                </p>
              </Card>
              <Card className="p-5 sm:p-6">
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="font-display text-2xl font-extrabold tracking-tight text-slate-950 focus:outline-none"
                >
                  How should we introduce you?
                </h1>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  This is how people recognise you in the rooms you join.
                </p>
                <div className="mt-5 space-y-4">
                  <Field label="Display name" htmlFor="onboarding-name" required>
                    <Input
                      id="onboarding-name"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </Field>
                  <Field
                    label="Profile handle"
                    htmlFor="onboarding-handle"
                    hint={
                      dataMode === "fixtures"
                        ? "Letters and numbers only"
                        : "Your registered handle cannot be changed"
                    }
                    required
                  >
                    <div className="relative">
                      <span className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-400">
                        @
                      </span>
                      <Input
                        id="onboarding-handle"
                        className="pl-7"
                        value={handle}
                        readOnly={dataMode !== "fixtures"}
                        onChange={(event) =>
                          setHandle(event.target.value.replace(/[^a-zA-Z0-9]/g, "").toLowerCase())
                        }
                      />
                    </div>
                  </Field>
                </div>
              </Card>
            </div>
          ) : null}

          {step === STEP_CREATE ? (
            <div>
              <div className="max-w-xl">
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                  Optional · where you work
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 focus:outline-none sm:text-4xl"
                >
                  Where do you create or work today?
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Pick the places you already publish or run your work. This only shapes your
                  workspace — you can skip it.
                </p>
              </div>
              <fieldset className="mt-6">
                <legend className="sr-only">Where you create or work today</legend>
                <div className="flex flex-wrap gap-2">
                  {CREATE_PLATFORMS.map((platform) => {
                    const active = createPlatforms.includes(platform);
                    return (
                      <Chip
                        key={platform}
                        active={active}
                        onClick={() => togglePlatform(platform)}
                        className="px-4 py-2.5 text-sm"
                      >
                        {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                        {platform}
                      </Chip>
                    );
                  })}
                </div>
              </fieldset>
              <div className="mt-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center">
                <ComingSoonBadge className="self-start">Connections coming soon</ComingSoonBadge>
                <p className="text-xs leading-5 text-slate-600">
                  This is a preference only. Nothing is linked and no account is accessed yet.
                </p>
              </div>
            </div>
          ) : null}

          {step === STEP_FIRST && role === "learner" ? (
            <div>
              <div className="max-w-xl">
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                  Your first step
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 focus:outline-none sm:text-4xl"
                >
                  Start with one useful lesson.
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {focusLabel
                    ? `Free-to-start courses matched to ${focusLabel}.`
                    : "Popular free-to-start courses from working practitioners."}{" "}
                  Pick one — it will be waiting on your home page.
                </p>
              </div>
              <div className="mt-6 space-y-3">
                {recommendations.map((course) => {
                  const active = selectedCourse?.id === course.id;
                  const free = courseIsFreeToStart(course, communities);
                  const lessons = course.modules.flatMap((module) => module.lessons);
                  return (
                    <Card
                      as="article"
                      key={course.id}
                      className={cn(
                        "p-4 transition-colors sm:p-5",
                        active ? "border-indigo-300 ring-1 ring-indigo-200" : "",
                      )}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCourseId(course.id)}
                        className="flex w-full items-start gap-3 text-left"
                      >
                        <BookOpen
                          className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{course.title}</span>
                            <Badge tone={free ? "green" : "outline"}>
                              {free ? "Free to start" : `${course.hours}h`}
                            </Badge>
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-slate-600">
                            {course.subtitle}
                          </span>
                          <span className="mt-2 block text-[11px] font-semibold text-slate-500">
                            {course.modules.length} modules · {lessons.length} lessons
                          </span>
                        </span>
                        {active ? (
                          <CheckCircle2
                            className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-0.5 h-5 w-5 shrink-0 text-slate-300"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </Card>
                  );
                })}

                {!recommendations.length ? (
                  <Card className="p-6 text-center">
                    <Compass className="mx-auto h-6 w-6 text-indigo-700" aria-hidden="true" />
                    <p className="mt-3 font-bold text-slate-900">Explore the catalogue next</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Your home page will point you at the best free starting point.
                    </p>
                  </Card>
                ) : null}

                {selectedCourse ? (
                  <p className="flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-xs leading-5 text-indigo-900">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    First up: {selectedCourse.modules[0]?.lessons[0]?.title ??
                      "the opening lesson"}{" "}
                    in {selectedCourse.title}.{" "}
                    <a
                      href={firstLessonHref(selectedCourse)}
                      className="font-bold underline underline-offset-2"
                    >
                      Open it now
                    </a>
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {step === STEP_FIRST && role === "creator" ? (
            <div>
              <div className="max-w-xl">
                <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                  Your first step
                </p>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 focus:outline-none sm:text-4xl"
                >
                  Turn your knowledge into a course.
                </h1>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {focusLabel
                    ? `We will set up your workspace around ${focusLabel}.`
                    : "We will set up your workspace and point you at the first lesson to draft."}
                </p>
              </div>
              <Card className="mt-6 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-700 text-white">
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                      Create your first course
                    </p>
                    <p className="text-sm font-bold text-slate-900">Four short steps</p>
                  </div>
                </div>
                <ol className="mt-4 space-y-3">
                  {[
                    ["Outline the promise", "One sentence: what will a member be able to do?"],
                    ["Draft the first lesson", "Ten minutes of teaching is enough to publish."],
                    ["Add outcomes and a cover", "Help people decide this course is for them."],
                    ["Publish and share the link", "Your community is the first audience."],
                  ].map(([title, hint], index) => (
                    <li key={title} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-800">
                        {index + 1}
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{title}</span>
                        <span className="block text-xs leading-5 text-slate-500">{hint}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-4 text-slate-500">
                  <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Course publishing is available from your creator workspace. Payments and live
                  sessions are coming soon.
                </p>
              </Card>
            </div>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="mt-4 text-sm font-medium text-red-600">
            {error}
          </p>
        ) : null}

        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {step > STEP_GOAL ? (
              <Button variant="secondary" onClick={back} className="w-full sm:w-auto">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
              </Button>
            ) : null}
            {step === STEP_CREATE ? (
              <Button variant="ghost" onClick={next} className="w-full sm:w-auto">
                Skip for now
              </Button>
            ) : null}
          </div>
          {step < TOTAL_STEPS ? (
            <Button onClick={next} className="w-full sm:w-auto">
              Continue
            </Button>
          ) : (
            <Button
              onClick={() => void finish()}
              disabled={submitting}
              className="w-full sm:w-auto"
            >
              {submitting
                ? "Saving..."
                : role === "creator"
                  ? "Open creator workspace"
                  : "Enter The Scenes"}{" "}
            </Button>
          )}
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-500">
          About a minute · everything can change later
        </p>
      </main>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Onboarding progress">
      {STEP_LABELS.map((label, index) => {
        const value = index + 1;
        const done = value < step;
        const current = value === step;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                done
                  ? "bg-indigo-700 text-white"
                  : current
                    ? "bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300"
                    : "bg-slate-100 text-slate-400",
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : value}
            </span>
            <span
              className={cn(
                "hidden truncate text-xs font-semibold sm:block",
                current ? "text-slate-900" : done ? "text-slate-600" : "text-slate-400",
              )}
            >
              {label}
            </span>
            {index < STEP_LABELS.length - 1 ? (
              <span
                className={cn("h-px flex-1", done ? "bg-indigo-300" : "bg-slate-200")}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
