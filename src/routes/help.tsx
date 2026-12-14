import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bell,
  ChevronDown,
  CircleHelp,
  LockKeyhole,
  Mail,
  Search,
  UserRound,
} from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Button, Card, Chip, EmptyState, buttonClass } from "@/components/ui";
import { FeedbackForm } from "@/features/feedback/feedback-form";

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "Help centre — The Scenes" },
      {
        name: "description",
        content:
          "Helpful answers for learners, creators and people building their first community.",
      },
    ],
  }),
  component: HelpPage,
});

const faqCategories = [
  "All topics",
  "Getting started",
  "Communities & posts",
  "Courses & learning",
  "Creators & commerce",
  "Account & privacy",
] as const;

type FaqCategory = (typeof faqCategories)[number];

const faqs: { category: Exclude<FaqCategory, "All topics">; question: string; answer: string }[] = [
  {
    category: "Getting started",
    question: "Can I explore before creating an account?",
    answer:
      "Yes. You can browse public communities and published courses without signing in. Create an account when you are ready to join a community or keep track of your learning.",
  },
  {
    category: "Getting started",
    question: "How do I create an account?",
    answer:
      "Use your own email address and choose a password. When email confirmation is enabled, follow the confirmation link before signing in. Never share your password or confirmation link with anyone.",
  },
  {
    category: "Communities & posts",
    question: "What happens when I join a community?",
    answer:
      "Your membership is attached to your account. You can return to the community and its published learning content while your membership is active.",
  },
  {
    category: "Communities & posts",
    question: "Can I publish posts and replies?",
    answer:
      "Yes, inside a community you have joined. Posts support images, links and embedded video from YouTube, Vimeo, Loom or Wistia, and members can reply and react. Reporting is still being finished, so creators moderate their own spaces for now.",
  },
  {
    category: "Courses & learning",
    question: "Is my course progress saved?",
    answer:
      "When you are signed in, enrolments and lesson completions are saved against your account. Your learning page uses that progress to help you continue where you stopped.",
  },
  {
    category: "Courses & learning",
    question: "Who creates the courses?",
    answer:
      "Courses are created by the people and teams who teach inside The Scenes. Creators set the modules, lessons, resources and publishing state before a course becomes visible to learners.",
  },
  {
    category: "Creators & commerce",
    question: "How do I start as a creator?",
    answer:
      "Choose the creator path when you create your account. The first creator tools are focused on setting up a community and building a useful course. More advanced tools will be introduced as they are ready.",
  },
  {
    category: "Creators & commerce",
    question: "Can learners pay for courses today?",
    answer:
      "Checkout, marketplace sales, refunds and creator payouts are built and ready, but they only switch on once the platform operator adds the live Paystack and Flutterwave keys. Until then the storefront shows its real not-configured state and no charge can be taken.",
  },
  {
    category: "Creators & commerce",
    question: "Can I host live video or upload large files?",
    answer:
      "The Scenes does not host live video. Creators schedule a session in the community calendar, share an external meeting link and members can add it to their own calendar. Lesson resources link to files you already host; profile and post images can be uploaded.",
  },
  {
    category: "Account & privacy",
    question: "How do I reset my password?",
    answer:
      "Use the Forgot password link on the sign-in page and follow the recovery email. The recovery link is single-use; never forward it or share it with support.",
  },
  {
    category: "Account & privacy",
    question: "How do I get help?",
    answer:
      "Use the feedback form below to report a problem or suggest an improvement. Do not include passwords, recovery links, payment details or private personal information.",
  },
];

const statusRows = [
  {
    service: "Communities, posts and replies",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Community feed, posts with images and embeds, replies, reactions and a member directory.",
  },
  {
    service: "Courses and lesson progress",
    status: "Live now",
    tone: "green" as const,
    detail: "Modules, lessons, linked resources and completion saved for signed-in learners.",
  },
  {
    service: "Events and RSVPs",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Community calendar, RSVPs, capacity and an .ics add-to-calendar file. Sessions meet through an external link.",
  },
  {
    service: "Live sessions with reminders",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Creators pick Zoom, Google Meet, YouTube Live, Microsoft Teams or another link, publish a session and attendees get in-app reminders at 24 hours, 1 hour and 15 minutes before it starts.",
  },
  {
    service: "Direct messages",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Private one-to-one conversations saved to your account, with unread counts and in-app alerts. Delivery is inside The Scenes, not SMS or email.",
  },
  {
    service: "Points, levels and leaderboards",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Participation points, creator-defined levels and weekly or monthly community rankings.",
  },
  {
    service: "Explore, search and categories",
    status: "Live now",
    tone: "green" as const,
    detail: "Published communities and courses across the launch categories.",
  },
  {
    service: "In-app notifications",
    status: "Live now",
    tone: "green" as const,
    detail: "Notifications inside The Scenes. Browser push delivery is not connected.",
  },
  {
    service: "Marketplace, checkout and payouts",
    status: "Ready for keys",
    tone: "amber" as const,
    detail:
      "Creator listings, Paystack and Flutterwave checkout, receipts, refunds and payout requests are built and integration-ready. They switch on once the platform operator adds the provider keys.",
  },
  {
    service: "Integrations (WhatsApp, email, custom domains)",
    status: "Coming Soon",
    tone: "amber" as const,
    detail:
      "These run on the creator's own accounts, so they are marked Coming Soon instead of being faked with a platform-managed connection.",
  },
  {
    service: "Installable web app",
    status: "Live now",
    tone: "green" as const,
    detail:
      "Install The Scenes from a supported browser. Native iOS and Android apps are not available.",
  },
  {
    service: "Reporting and moderation tools",
    status: "Later",
    tone: "slate" as const,
    detail: "Reporting a post or profile is not connected yet. Creators moderate their own spaces.",
  },
  {
    service: "Creator following and activity feeds",
    status: "Later",
    tone: "slate" as const,
    detail: "Persisted follow lists and public activity. Published creator pages are already live.",
  },
  {
    service: "Native video and live rooms",
    status: "Later",
    tone: "slate" as const,
    detail:
      "The Scenes does not host video. Live sessions point to the creator's chosen external provider (Zoom, Meet, Teams, YouTube Live or another link).",
  },
  {
    service: "Platform-managed lesson files",
    status: "Later",
    tone: "slate" as const,
    detail: "Lesson resources link out. Profile and post images can be uploaded.",
  },
  {
    service: "Browser push notifications",
    status: "Later",
    tone: "slate" as const,
    detail: "In-app notifications work today. Opt-in push delivery to a device is not connected.",
  },
  {
    service: "AI tools and advanced analytics",
    status: "Later",
    tone: "slate" as const,
    detail: "Creator assistance, audience insights and deeper reporting.",
  },
];

function HelpPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FaqCategory>("All topics");
  const currentRoute = useRouterState({
    // `href` is the origin-less path (pathname + search + hash), which is exactly the safe internal
    // route the feedback schema accepts. `search` is an object and would stringify as "[object Object]".
    select: (state) => state.location.href,
  });

  const visibleFaqs = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return faqs.filter((faq) => {
      const categoryMatch = category === "All topics" || faq.category === category;
      const queryMatch =
        !normalized ||
        `${faq.question} ${faq.answer} ${faq.category}`.toLowerCase().includes(normalized);
      return categoryMatch && queryMatch;
    });
  }, [category, query]);

  return (
    <PublicShell active="/help">
      <section className="border-b border-rule bg-cotton">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <Badge tone="clay">
            <CircleHelp className="h-3 w-3" /> Help centre
          </Badge>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
            What do you need to know?
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-ink-2">
            Answers about the product, what works today and what is not available yet.
          </p>
          <div className="mt-6 flex max-w-2xl items-center gap-2 rounded-xl border border-rule-2 bg-cotton p-2 shadow-sm focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/15">
            <Search className="ml-2 h-5 w-5 shrink-0 text-muted" />
            <label htmlFor="help-search" className="sr-only">
              Search the help centre
            </label>
            <input
              id="help-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search accounts, courses, payments or privacy"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded-full px-3 text-xs font-bold text-muted hover:bg-paper-2"
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {faqCategories.map((item) => (
              <Chip key={item} active={category === item} onClick={() => setCategory(item)}>
                {item}
              </Chip>
            ))}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <ol className="mt-6 border-t border-rule">
          {[
            { label: "Start exploring", href: "/explore", note: "Find a community" },
            { label: "Open my learning", href: "/my-learning", note: "Continue a course" },
            { label: "Creator workspace", href: "/dashboard/creator", note: "See the tools" },
            { label: "Service status", href: "#status", note: "What is connected" },
          ].map((item, index) => (
            <li key={item.label}>
              <a
                href={item.href}
                className="group flex items-baseline gap-4 border-b border-rule py-5 transition-colors hover:bg-paper-2"
              >
                <span className="font-mono text-xs font-semibold text-muted tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{item.label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{item.note}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
        <section id="faq" className="mt-8 scroll-mt-24" aria-labelledby="faq-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="faq-heading"
                className="font-display text-2xl font-extrabold tracking-tight text-ink"
              >
                Common questions
              </h2>
              <p className="mt-1 text-sm text-muted">
                {visibleFaqs.length} {visibleFaqs.length === 1 ? "answer" : "answers"} in this view
              </p>
            </div>
            <a href="#status" className="text-xs font-bold text-indigo-700">
              Jump to service status
            </a>
          </div>

          {visibleFaqs.length ? (
            <div className="mt-4 divide-y divide-rule overflow-hidden rounded-xl border border-rule bg-cotton">
              {visibleFaqs.map((faq, index) => (
                <details
                  key={`${faq.category}-${faq.question}`}
                  className="group"
                  open={index === 0 && !query && category === "All topics"}
                >
                  <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-4 hover:bg-paper-2 [&::-webkit-details-marker]:hidden">
                    <span className="mt-0.5 rounded bg-paper-2 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-muted uppercase">
                      {faq.category}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-bold text-ink">
                      {faq.question}
                    </span>
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-4 pl-[8.4rem]">
                    <p className="text-sm leading-7 text-ink-2">{faq.answer}</p>
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <EmptyState
              className="mt-4"
              type="no-results"
              icon={<CircleHelp className="h-5 w-5" />}
              title="No answers match that search"
              description="Try a broader term, or clear the topic filter."
              helperText="Search covers accounts, communities, courses and creator tools."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setCategory("All topics");
                  }}
                >
                  Reset search
                </Button>
              }
            />
          )}
        </section>
        <section id="status" className="mt-10 scroll-mt-24" aria-labelledby="status-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                Honest status
              </p>
              <h2
                id="status-heading"
                className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink"
              >
                What is live and what is not
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
                A straight status list for this release. Live means a member or creator can use it
                today; later means it is not connected.
              </p>
            </div>
            <Badge tone="slate">Current release</Badge>
          </div>
          <Card className="mt-4 overflow-hidden md:hidden">
            <ul className="divide-y divide-rule">
              {statusRows.map((row) => (
                <li key={row.service} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold text-ink">{row.service}</h3>
                    <Badge tone={row.tone}>{row.status}</Badge>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-ink-2">{row.detail}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="mt-4 hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-paper-2 text-[10px] font-bold tracking-[0.12em] text-muted uppercase">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Service
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {statusRows.map((row) => (
                    <tr key={row.service} className="hover:bg-paper-2">
                      <td className="px-4 py-3 font-semibold text-ink">{row.service}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={row.tone}>{row.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs leading-5 text-ink-2">{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
        <section id="feedback" className="mt-10 scroll-mt-24" aria-labelledby="feedback-heading">
          <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Mail className="h-4 w-4 text-indigo-700" />
                <h2 id="feedback-heading" className="font-display text-xl font-extrabold text-ink">
                  Send feedback
                </h2>
              </div>
              <p className="mt-1 text-sm leading-6 text-ink-2">
                Tell us what is working, what is broken or what you would like to see next. Include
                only what you are comfortable sharing — never passwords, card numbers or private
                personal information.
              </p>
              <FeedbackForm route={currentRoute} />
            </Card>
            <div className="space-y-4">
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <LockKeyhole className="h-4 w-4 text-indigo-700" /> Before you type
                </h2>
                <p className="mt-2 text-xs leading-5 text-ink-2">
                  Do not enter passwords, card numbers, API keys or private personal information.
                  Keep private credentials and recovery links out of feedback messages.
                </p>
              </Card>
              <Card className="p-5">
                <h2 className="text-sm font-bold text-ink">Ready to begin?</h2>
                <p className="mt-1.5 text-xs leading-5 text-ink-2">
                  Create an account and choose whether you want to learn or build a community.
                </p>
                <a href="/register" className={buttonClass("secondary", "md", "mt-3 w-full")}>
                  Get started free
                </a>
              </Card>
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <UserRound className="h-4 w-4 text-indigo-700" /> Account help
                </h2>
                <p className="mt-1.5 text-xs leading-5 text-ink-2">
                  Sign in with your own account details. Use password recovery if you cannot access
                  your account.
                </p>
                <a href="/login" className={buttonClass("ghost", "sm", "mt-2 px-0")}>
                  Open sign in
                </a>
              </Card>
            </div>
          </div>
        </section>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-rule pt-6 text-xs text-muted">
          <a href="/about" className="font-semibold hover:text-indigo-700">
            About The Scenes
          </a>
          <a href="/register" className="font-semibold hover:text-indigo-700">
            Get started free
          </a>
          <a href="/explore" className="font-semibold hover:text-indigo-700">
            Explore
          </a>
          <span className="inline-flex items-center gap-1">
            <Bell className="h-3.5 w-3.5" /> In-app notifications and direct messages are live;
            browser push is not connected yet
          </span>
        </div>
      </div>
    </PublicShell>
  );
}
