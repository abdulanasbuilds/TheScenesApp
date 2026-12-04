import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bell,
  BookOpen,
  ChevronDown,
  CircleHelp,
  Compass,
  LockKeyhole,
  Mail,
  Search,
  ShieldCheck,
  Sparkles,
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
    question: "Can I publish posts and comments?",
    answer:
      "Community conversations will open after the reporting, moderation and member-safety controls are ready. We will not accept public posts before those safeguards are in place.",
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
      "Courses are intended to be created by the people and teams who teach inside The Scenes. Each published course should make its learning outcomes, lessons and resources clear before a learner enrols.",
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
      "Checkout, subscriptions, marketplace sales and creator payouts are not available yet. We will only enable them after payment confirmation, refunds, disputes, verification and payout handling have been tested.",
  },
  {
    category: "Creators & commerce",
    question: "Can I host live video or upload large files?",
    answer:
      "Native video hosting, live rooms and platform-managed file storage are not available yet. The first learning release is designed around lesson content and secure external resources.",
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
    service: "Community posts and comments",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Member conversations, replies, reactions and reporting.",
  },
  {
    service: "Events and community calendars",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Event scheduling, RSVPs, reminders and attendance.",
  },
  {
    service: "Member directories and leaderboards",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Member discovery, public profiles and participation rankings.",
  },
  {
    service: "Creator following and activity feeds",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Follow lists and public activity. Published creator pages are already live.",
  },
  {
    service: "Native video and live rooms",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Live sessions, recordings and hosted video.",
  },
  {
    service: "Platform file storage",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Secure uploads, private downloads and resource delivery.",
  },
  {
    service: "Marketplace and checkout",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Creator listings, secure purchases and customer receipts.",
  },
  {
    service: "Creator payouts",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Verification, earnings reconciliation, refunds and scheduled settlements.",
  },
  {
    service: "AI tools and advanced analytics",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Creator assistance, audience insights and deeper reporting.",
  },
  {
    service: "Messaging and browser push",
    status: "Not yet available",
    tone: "slate" as const,
    detail: "Private conversations and opt-in browser notifications.",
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
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <Badge tone="clay">
            <CircleHelp className="h-3 w-3" /> Help centre
          </Badge>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            What do you need to know?
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">
            Answers about the product, what works today and what is not available yet.
          </p>

          <div className="mt-6 flex max-w-2xl items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/15">
            <Search className="ml-2 h-5 w-5 shrink-0 text-slate-400" />
            <label htmlFor="help-search" className="sr-only">
              Search the help centre
            </label>
            <input
              id="help-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search accounts, courses, payments or privacy"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="rounded-full px-3 text-xs font-bold text-slate-500 hover:bg-slate-100"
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Compass, label: "Start exploring", href: "/explore", note: "Find a community" },
            {
              icon: BookOpen,
              label: "Open my learning",
              href: "/my-learning",
              note: "Continue a course",
            },
            {
              icon: Sparkles,
              label: "Creator workspace",
              href: "/dashboard/creator",
              note: "See the tools",
            },
            {
              icon: ShieldCheck,
              label: "Service status",
              href: "#status",
              note: "What is connected",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.label}
                href={item.href}
                className="group rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-indigo-300"
              >
                <Icon className="h-5 w-5 text-indigo-700" />
                <p className="mt-2 text-sm font-bold text-slate-900">{item.label}</p>
                <p className="mt-0.5 text-xs text-slate-500">{item.note}</p>
                <ArrowRight className="mt-3 h-3.5 w-3.5 text-slate-300 group-hover:text-indigo-700" />
              </a>
            );
          })}
        </div>

        <section id="faq" className="mt-8 scroll-mt-24" aria-labelledby="faq-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="faq-heading"
                className="font-display text-2xl font-extrabold tracking-tight text-slate-900"
              >
                Common questions
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {visibleFaqs.length} {visibleFaqs.length === 1 ? "answer" : "answers"} in this view
              </p>
            </div>
            <a href="#status" className="text-xs font-bold text-indigo-700">
              Jump to service status
            </a>
          </div>

          {visibleFaqs.length ? (
            <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {visibleFaqs.map((faq, index) => (
                <details
                  key={`${faq.category}-${faq.question}`}
                  className="group"
                  open={index === 0 && !query && category === "All topics"}
                >
                  <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-4 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                    <span className="mt-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-slate-500 uppercase">
                      {faq.category}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-bold text-slate-900">
                      {faq.question}
                    </span>
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-4 pl-[8.4rem]">
                    <p className="text-sm leading-7 text-slate-600">{faq.answer}</p>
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
                className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900"
              >
                What is not available yet
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
                These tools are not part of the current release. Nothing here is simulated or
                half-enabled.
              </p>
            </div>
            <Badge tone="slate">Future releases</Badge>
          </div>

          <Card className="mt-4 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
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
                <tbody className="divide-y divide-slate-100">
                  {statusRows.map((row) => (
                    <tr key={row.service} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.service}</td>
                      <td className="px-4 py-3">
                        <Badge tone={row.tone}>{row.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs leading-5 text-slate-600">{row.detail}</td>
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
                <h2
                  id="feedback-heading"
                  className="font-display text-xl font-extrabold text-slate-900"
                >
                  Send feedback
                </h2>
              </div>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Tell us what is working, what is broken or what you would like to see next. Include
                only what you are comfortable sharing — never passwords, card numbers or private
                personal information.
              </p>
              <FeedbackForm route={currentRoute} />
            </Card>

            <div className="space-y-4">
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <LockKeyhole className="h-4 w-4 text-indigo-700" /> Before you type
                </h2>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  Do not enter passwords, card numbers, API keys or private personal information.
                  Keep private credentials and recovery links out of feedback messages.
                </p>
              </Card>
              <Card className="p-5">
                <h2 className="text-sm font-bold text-slate-900">Ready to begin?</h2>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">
                  Create an account and choose whether you want to learn or build a community.
                </p>
                <a href="/register" className={buttonClass("secondary", "md", "mt-3 w-full")}>
                  Get started free
                </a>
              </Card>
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <UserRound className="h-4 w-4 text-indigo-700" /> Account help
                </h2>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">
                  Sign in with your own account details. Use password recovery if you cannot access
                  your account.
                </p>
                <a href="/login" className={buttonClass("ghost", "sm", "mt-2 px-0")}>
                  Open sign in <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </Card>
            </div>
          </div>
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-slate-200 pt-6 text-xs text-slate-500">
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
            <Bell className="h-3.5 w-3.5" /> Messaging and push notifications are not available yet
          </span>
        </div>
      </div>
    </PublicShell>
  );
}
