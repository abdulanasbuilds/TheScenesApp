import { useState, type ReactNode } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ClassroomPreview,
  CommunityPreview,
  CommunityFrontDoorPreview,
  CreatorWorkspacePreview,
  LessonPathPreview,
  LivePreview,
  ProgressPreview,
} from "@/features/marketing/product-previews";

export const marketingContainer = "mx-auto w-full max-w-[1200px] px-5 sm:px-8";

/* ------------------------------------------------------------------ heroes */

export function StageHero({
  title,
  description,
  actions,
  footnote,
  children,
  compact = false,
}: {
  title: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  footnote?: ReactNode;
  children?: ReactNode;
  compact?: boolean;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-indigo-700 text-white">
      <div
        className={cn(
          "relative",
          marketingContainer,
          compact ? "pt-14 pb-16 sm:pt-16 sm:pb-20" : "pt-14 pb-14 sm:pt-16 sm:pb-16",
        )}
      >
        <div className="mx-auto max-w-3xl text-center">
          <h1
            className={cn(
              "font-display font-extrabold tracking-[-0.045em] text-balance",
              compact
                ? "text-[clamp(2.35rem,5vw,4.4rem)] leading-[0.98]"
                : "text-[clamp(2.75rem,6.2vw,5.25rem)] leading-[0.94]",
            )}
          >
            {title}
          </h1>
          <p className="mx-auto mt-6 max-w-[640px] text-base leading-7 text-indigo-100/85 sm:text-lg sm:leading-8">
            {description}
          </p>
          {actions ? (
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              {actions}
            </div>
          ) : null}
          {footnote ? <p className="mt-4 text-xs text-indigo-200/90">{footnote}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export function StageAction({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
}) {
  if (variant === "ghost") {
    return (
      <a
        href={href}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/30 px-6 text-[15px] font-semibold text-white transition-colors hover:border-white/50 hover:bg-white/10"
      >
        {children}
      </a>
    );
  }
  return (
    <a
      href={href}
      className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-clay-600 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-clay-700"
    >
      {children}
    </a>
  );
}

/**
 * Light hero for the inner public pages. The live site keeps the indigo stage for the home
 * page only; About, For creators and Help open on a white band.
 */
export function LightHero({
  title,
  description,
  actions,
  footnote,
  children,
}: {
  title: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  footnote?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="border-b border-rule bg-cotton">
      <div className={cn("py-12 sm:py-16", marketingContainer)}>
        <div className="max-w-3xl">
          <h1 className="max-w-[18ch] font-display text-[clamp(2.5rem,5vw,4.25rem)] leading-[0.98] font-extrabold tracking-[-0.045em] text-ink text-balance">
            {title}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-ink-2 sm:text-lg sm:leading-8">
            {description}
          </p>
          {actions ? (
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">{actions}</div>
          ) : null}
          {footnote ? <p className="mt-4 text-xs leading-5 text-muted">{footnote}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export function LightAction({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  return (
    <a
      href={href}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-[14px] font-semibold transition-colors",
        variant === "primary"
          ? "bg-indigo-700 text-white hover:bg-indigo-800"
          : "border border-rule-2 bg-white text-ink hover:border-indigo-200 hover:text-indigo-700",
      )}
    >
      {children}
    </a>
  );
}

export function CategoryStrip({ categories }: { categories: readonly string[] }) {
  return (
    <div className="mx-auto mt-14 max-w-4xl border-t border-white/15 pt-6">
      <p className="text-center text-[12px] text-indigo-200/80">
        Learn across the work that is changing
      </p>
      <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {categories.map((category) => (
          <li key={category} className="text-[12px] font-medium text-indigo-100/75">
            {category}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* --------------------------------------------------------------- showcase */

const showcaseTabs = [
  {
    id: "community",
    label: "Community",
    heading: "A room that stays on topic.",
    body: "Every scene has a feed, posts and replies with room for the work — not a timeline an algorithm rearranges.",
    bullets: [
      "Posts, replies and reactions in one thread",
      "A member directory you can actually browse",
      "Categories that keep the work findable",
    ],
    Preview: CommunityPreview,
  },
  {
    id: "classroom",
    label: "Classroom",
    heading: "Teach in a sequence.",
    body: "Publish a course as modules and lessons, add the resources, and let each learner keep their place.",
    bullets: [
      "Modules, lessons and linked resources",
      "Completion saved per learner",
      "A clear next lesson on return",
    ],
    Preview: ClassroomPreview,
  },
  {
    id: "live",
    label: "Live & events",
    heading: "Put a date in the diary.",
    body: "Schedule a session, open registration and keep the details with the community they belong to.",
    bullets: [
      "Events on the community calendar",
      "Registration with a seat count",
      "Recaps and resources stay in the room",
    ],
    Preview: LivePreview,
  },
  {
    id: "progress",
    label: "Progress",
    heading: "Make progress visible.",
    body: "Member profiles carry the level and points earned from lessons, posts and events, so the room can see who is doing the work.",
    bullets: [
      "Levels and points on each member profile",
      "Roles for the people who host the room",
      "The next lesson waiting on the member home",
    ],
    Preview: ProgressPreview,
  },
] as const;

export function ProductShowcase() {
  const [active, setActive] = useState<(typeof showcaseTabs)[number]["id"]>("community");
  const tab = showcaseTabs.find((item) => item.id === active) ?? showcaseTabs[0];
  const Preview = tab.Preview;

  return (
    <section className="relative overflow-hidden bg-cotton pt-20 pb-24 text-ink sm:pt-24 sm:pb-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rule to-transparent"
      />
      <div className={marketingContainer}>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-[clamp(2rem,4.2vw,3.5rem)] leading-[1.02] font-extrabold tracking-[-0.04em] text-balance">
            One place for the whole class.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-ink-2">
            One working home for the discussion, the lessons and the people learning with you.
          </p>
        </div>
        <div
          className="mx-auto mt-10 grid max-w-md grid-cols-2 gap-2 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center"
          role="group"
          aria-label="Product areas"
        >
          {showcaseTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={active === item.id}
              onClick={() => setActive(item.id)}
              className={cn(
                "rounded-full px-4 py-2 text-[13px] font-medium transition-colors sm:shrink-0",
                active === item.id
                  ? "bg-indigo-700 text-white"
                  : "border border-rule-2 text-ink-2 hover:border-ink-3 hover:text-ink",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div id={"showcase-" + tab.id} className="mt-8" aria-live="polite">
          {/*
            Full container width on purpose: a screenshot of a 1280px screen only stays readable
            when it is shown close to its own size, so the panel leads and the copy supports it.
          */}
          <figure className="mx-auto max-w-[1120px]">
            <div aria-hidden="true">
              <Preview />
            </div>
            <figcaption className="mt-4 text-[11px] leading-5 text-muted">
              Screenshot of The Scenes, captured from the running app with example content. Not a
              customer account or a testimonial.
            </figcaption>
          </figure>
          <div className="mx-auto mt-10 grid max-w-[1120px] gap-x-10 gap-y-6 border-t border-rule pt-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div>
              <h3 className="font-display text-[clamp(1.5rem,2.4vw,2rem)] leading-[1.1] font-bold tracking-[-0.03em]">
                {tab.heading}
              </h3>
              <p className="mt-3 max-w-md text-sm leading-6 text-ink-2">{tab.body}</p>
            </div>
            <ul className="grid gap-x-8 gap-y-3 self-center sm:grid-cols-2 md:grid-cols-3">
              {tab.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start gap-2.5 text-[13px] leading-6 text-ink-2"
                >
                  <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                  {bullet}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- sections */

export function SectionIntro({
  title,
  description,
  align = "center",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  align?: "center" | "left";
  className?: string;
}) {
  return (
    <div
      className={cn(align === "center" ? "mx-auto max-w-3xl text-center" : "max-w-3xl", className)}
    >
      <h2 className="font-display text-[clamp(2rem,4vw,3.5rem)] leading-[1.02] font-bold tracking-[-0.04em] text-ink text-balance">
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            "mt-4 text-base leading-7 text-ink-2",
            align === "center" ? "mx-auto max-w-2xl" : "max-w-xl",
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}

export function EditorialTiles({
  title,
  description,
  items,
}: {
  title: ReactNode;
  description?: ReactNode;
  items: readonly { title: string; body: string; href: string; link: string }[];
}) {
  return (
    <section className="border-y border-rule bg-paper py-20 sm:py-28">
      <div className={marketingContainer}>
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
          <SectionIntro title={title} align="left" />
          {description ? (
            <p className="max-w-md text-sm leading-6 text-ink-2 lg:justify-self-end">
              {description}
            </p>
          ) : null}
        </div>
        <div className="mt-12 grid gap-x-10 gap-y-8 border-t border-rule pt-8 md:grid-cols-3">
          {items.map((item) => (
            <article key={item.title} className="flex flex-col">
              <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-ink">
                {item.title}
              </h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-ink-2">{item.body}</p>
              <a
                href={item.href}
                className="mt-6 text-[13px] font-semibold text-indigo-700 hover:text-indigo-900"
              >
                {item.link}
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Copy plus one large product screenshot.
 *
 * The screenshot is the evidence, so it gets the full container width under the copy rather than a
 * half-width column: a 1280px interface squeezed into 560px is unreadable at any size.
 */
export function FeatureSplit({
  title,
  body,
  bullets,
  visual,
  link,
  tone = "white",
  note,
}: {
  title: ReactNode;
  body: ReactNode;
  bullets: readonly string[];
  visual: ReactNode;
  link?: { href: string; label: string };
  tone?: "white" | "paper" | "indigo";
  note?: string;
}) {
  const toneClass = {
    white: "bg-cotton",
    paper: "bg-paper",
    indigo: "bg-indigo-50",
  }[tone];

  return (
    <section className={cn("overflow-hidden py-20 sm:py-28", toneClass)}>
      <div className={marketingContainer}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end lg:gap-16">
          <div className="min-w-0">
            <h2 className="font-display text-[clamp(1.9rem,3.4vw,3rem)] leading-[1.04] font-extrabold tracking-[-0.04em] text-ink text-balance">
              {title}
            </h2>
            <div className="mt-4 max-w-lg text-[15px] leading-7 text-ink-2">{body}</div>
          </div>
          <div className="min-w-0">
            <ul className="space-y-3">
              {bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-3 text-sm leading-6 text-ink-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700">
                    <Check className="h-3 w-3" />
                  </span>
                  {bullet}
                </li>
              ))}
            </ul>
            {link ? (
              <a
                href={link.href}
                className="mt-6 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
              >
                {link.label}
              </a>
            ) : null}
          </div>
        </div>
        <div className="mx-auto mt-12 max-w-[1040px]">{visual}</div>
        {note ? (
          <p className="mx-auto mt-4 max-w-[1040px] text-[11px] leading-5 text-muted">{note}</p>
        ) : null}
      </div>
    </section>
  );
}

const faqs = [
  {
    question: "Is The Scenes free?",
    answer:
      "Joining is free. There is no payment setup on The Scenes today: the platform does not process payments or creator payouts yet.",
  },
  {
    question: "Can I sell a course here?",
    answer:
      "Not yet. Checkout, payments and payouts are not live. You can publish a community, a course and events now, and keep selling through the channels you already use.",
  },
  {
    question: "What can I publish today?",
    answer:
      "A community with posts and replies, courses with modules, lessons and linked resources, events with registration, plus member profiles, points and leaderboards.",
  },
  {
    question: "Do members need to install an app?",
    answer:
      "No. The Scenes works in the browser, and members can add it to their phone home screen. There is no app store listing in this release.",
  },
  {
    question: "How do people find my community?",
    answer:
      "Published communities appear in Explore, in their category and in search. A public community page can be shared directly; people join the community to take part.",
  },
  {
    question: "What is not available yet?",
    answer:
      "Payments and payouts, the marketplace, hosted live video, private messaging and push delivery. Native apps are not in the stores. The Help centre keeps the current status list; we do not promise dates.",
  },
];

export function FaqSection({
  items = faqs,
  title = "Questions people ask before starting.",
  description = "Short answers, including the ones that are still no.",
}: {
  items?: ReadonlyArray<{ question: string; answer: string }>;
  title?: string;
  description?: string;
}) {
  return (
    <section className="bg-white py-20 sm:py-28">
      <div className={marketingContainer}>
        <SectionIntro title={title} description={description} />
        <div className="mx-auto mt-10 max-w-3xl border-t border-rule">
          {items.map((item) => (
            <details key={item.question} className="group border-b border-rule">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left [&::-webkit-details-marker]:hidden">
                <span className="font-display text-[15px] font-semibold tracking-[-0.01em] text-ink sm:text-base">
                  {item.question}
                </span>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-rule text-muted group-open:border-indigo-200 group-open:bg-indigo-50 group-open:text-indigo-700">
                  <Plus className="h-3 w-3 group-open:hidden" />
                  <Minus className="hidden h-3 w-3 group-open:block" />
                </span>
              </summary>
              <p className="max-w-[62ch] pb-6 text-sm leading-6 text-ink-2">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCTA({
  title = "Start with one useful lesson.",
  body = "Open a scene, publish the first lesson and invite the people who already ask you questions.",
  primary = { href: "/register?role=creator", label: "Create your scene" },
  secondary = { href: "/explore", label: "Explore communities" },
}: {
  title?: string;
  body?: string;
  primary?: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <section className="border-t border-rule bg-indigo-50 px-5 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-4xl text-center">
        <h2 className="font-display text-[clamp(2rem,4.4vw,3.5rem)] leading-[1.02] font-extrabold tracking-[-0.04em] text-ink text-balance">
          {title}
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-7 text-ink-2">{body}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={primary.href}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-indigo-800"
          >
            {primary.label}
          </a>
          <a
            href={secondary.href}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-rule-2 bg-white px-6 text-[15px] font-semibold text-ink transition-colors hover:border-indigo-200 hover:text-indigo-700"
          >
            {secondary.label}
          </a>
        </div>
      </div>
    </section>
  );
}

export function PrincipleGrid({
  items,
}: {
  items: ReadonlyArray<{ title: string; body: string }>;
}) {
  return (
    <div className="grid gap-x-10 gap-y-8 border-t border-rule pt-8 sm:grid-cols-2">
      {items.map((item) => (
        <article key={item.title}>
          <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-ink">
            {item.title}
          </h3>
          <p className="mt-2 text-sm leading-6 text-ink-2">{item.body}</p>
        </article>
      ))}
    </div>
  );
}

export function StatusLedger({
  live,
  notLive,
}: {
  live: { title: string; items: readonly string[] };
  notLive: { title: string; items: readonly string[] };
}) {
  return (
    <div className="grid gap-x-10 gap-y-8 border-t border-rule pt-8 md:grid-cols-2">
      <div>
        <p className="text-sm font-semibold text-ink">{live.title}</p>
        <ul className="mt-3 space-y-2.5">
          {live.items.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-ink-2">
              <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-indigo-700" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-sm font-semibold text-ink">{notLive.title}</p>
        <ul className="mt-3 space-y-2.5">
          {notLive.items.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-ink-2">
              <Minus className="mt-1 h-3.5 w-3.5 shrink-0 text-muted" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function WorkflowSteps({
  steps,
}: {
  steps: ReadonlyArray<{ title: string; body: string }>;
}) {
  return (
    <ol className="border-t border-rule">
      {steps.map((step) => (
        <li
          key={step.title}
          className="grid gap-2 border-b border-rule py-6 sm:grid-cols-[1fr_1.1fr] sm:items-baseline sm:gap-8 sm:py-8"
        >
          <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-ink">
            {step.title}
          </h3>
          <p className="text-sm leading-6 text-ink-2">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function DarkStatement({
  title,
  body,
  children,
}: {
  title: ReactNode;
  body?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="bg-slate-950 py-20 text-white sm:py-24">
      <div className={marketingContainer}>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-[clamp(1.9rem,3.8vw,3.25rem)] leading-[1.04] font-extrabold tracking-[-0.04em]">
            {title}
          </h2>
          {body ? <p className="mt-4 text-sm leading-7 text-indigo-100/75">{body}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export function CreatorBand() {
  return (
    <section className="border-b border-rule bg-cotton py-16 sm:py-24">
      <div className={marketingContainer}>
        <div className="relative isolate overflow-hidden rounded-2xl bg-slate-950 p-7 pb-10 text-white sm:p-12 sm:pb-12 lg:p-14 lg:pb-0">
          <div className="relative">
            <div className="max-w-3xl">
              <h2 className="font-display text-[clamp(2rem,4vw,3.5rem)] leading-[1.02] font-extrabold tracking-[-0.04em] text-balance">
                Teach with the room you already have.
              </h2>
              <p className="mt-4 max-w-lg text-[15px] leading-7 text-indigo-100/75">
                You already have an audience on social and a list of names in a spreadsheet. The
                Scenes gives those people somewhere to belong between posts — and gives you one
                workspace for the community, the course and the calendar.
              </p>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {[
                  "Publish a community under your own name",
                  "Draft a course without leaving the platform",
                  "Keep events and registration in the same room",
                  "See members and progress in one workspace",
                ].map((bullet) => (
                  <li
                    key={bullet}
                    className="flex items-start gap-2.5 text-[13px] leading-5 text-indigo-100/85"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-indigo-200">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                    {bullet}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <StageAction href="/register?role=creator">Open a creator workspace</StageAction>
                <StageAction href="/become-a-teacher" variant="ghost">
                  How creators use The Scenes
                </StageAction>
              </div>
              <p className="mt-5 max-w-md text-[11px] leading-5 text-indigo-200/70">
                Payments and payouts are not live yet. You can run the teaching now and keep selling
                through your existing channels.
              </p>
            </div>
            {/*
              The screenshot sits below the copy and breaks slightly out of the card, so the
              workspace reads at a size where the checklist inside it is still legible.
            */}
            <div className="mt-10 min-w-0 lg:-mb-12 lg:mr-[-1rem]">
              <div aria-hidden="true">
                <CreatorWorkspacePreview />
              </div>
              <p className="mt-4 text-[11px] leading-5 text-indigo-200/70">
                Screenshot of the creator workspace, captured from the running app. Not a customer
                account.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
export function PreviewFrame({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <figure>
      <div aria-hidden="true">{children}</div>
      {caption ? (
        <figcaption className="mt-4 text-[11px] leading-5 text-muted">{caption}</figcaption>
      ) : null}
    </figure>
  );
}
export { ClassroomPreview, CommunityFrontDoorPreview, CommunityPreview, LessonPathPreview };
/* Kept as named re-exports so route files can compose sections without reaching past this module. */
