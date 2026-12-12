import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import {
  ClassroomPreview,
  CommunityPreview,
  FaqSection,
  FeatureSplit,
  FinalCTA,
  LightAction,
  LightHero,
  PreviewFrame,
  SectionIntro,
  WorkflowSteps,
  marketingContainer,
} from "@/features/marketing/sections";

export const Route = createFileRoute("/become-a-teacher")({
  head: () => ({
    meta: [
      { title: "For creators — The Scenes" },
      {
        name: "description",
        content:
          "Turn what you know into a community, a course and a calendar people can join. See what is live on The Scenes today.",
      },
      { property: "og:title", content: "For creators — The Scenes" },
      {
        property: "og:description",
        content:
          "One workspace for your community, classroom and live sessions. No payment setup today.",
      },
    ],
  }),
  component: BecomeATeacher,
});

const steps = [
  {
    title: "Create your profile and scene",
    body: "Claim your name, describe the room and choose the category it belongs to. Your public creator page becomes the front door.",
  },
  {
    title: "Publish the first lesson",
    body: "Draft a course, add modules and lessons, add the resources people need. Publish when one path works from start to finish.",
  },
  {
    title: "Put a date in the diary",
    body: "Schedule the first live session, add the meeting link and open registration. The event lives with the community it belongs to.",
  },
  {
    title: "Invite the people already asking",
    body: "Share your public page. Members join, introduce themselves and start with the first lesson instead of another saved link.",
  },
] as const;

const liveNow = [
  "A public creator and community page",
  "Posts, replies, reactions and a member directory",
  "Courses with modules, lessons and linked resources",
  "Learner progress saved lesson by lesson",
  "Events with schedules, registration and calendar files",
  "Points, levels and weekly leaderboards",
] as const;

const notYet = [
  "Payments, checkout and creator payouts",
  "Paid memberships and marketplace products",
  "Native video hosting for live sessions",
  "Push notification delivery to devices",
] as const;

function BecomeATeacher() {
  return (
    <PublicShell active="/become-a-teacher">
      <LightHero
        eyebrow="For creators"
        pill="indigo"
        title={
          <>
            Turn what you know
            <br /> into a place
            <br className="sm:hidden" /> people learn.
          </>
        }
        description="Bring your community, course and live sessions into one place under your own name. The Scenes handles the structure; you bring the work."
        actions={
          <>
            <LightAction href="/register?role=creator">
              Open a creator workspace <ArrowRight className="h-4 w-4" />
            </LightAction>
            <LightAction href="/help#status" variant="secondary">
              See what is live <ExternalLink className="h-4 w-4" />
            </LightAction>
          </>
        }
        footnote="No payment required to open a workspace · payments are not live yet"
      />

      <section className="bg-cotton py-20 sm:py-28">
        <div className={marketingContainer}>
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <SectionIntro
              align="left"
              eyebrow="How it works"
              title="A practice, not a content pile."
            />
            <p className="max-w-md text-sm leading-6 text-ink-2 lg:justify-self-end">
              Four steps from the first lesson to a room that can run without you in every thread.
            </p>
          </div>
          <div className="mt-10">
            <WorkflowSteps steps={steps} />
          </div>
        </div>
      </section>

      <FeatureSplit
        eyebrow="The classroom"
        title="Publish a sequence, not a folder."
        body={
          <>
            <p>
              A course is a path: modules, lessons, a resource where it is needed and a clear next
              step when someone comes back.
            </p>
            <p className="mt-3">
              Learners keep their place automatically. You keep the outline visible, so the course
              can grow without becoming a pile of links.
            </p>
          </>
        }
        bullets={[
          "Draft and publish modules and lessons in order",
          "Keep links and resources next to the lesson that needs them",
          "See completion without asking people to report back",
        ]}
        link={{ href: "/register?role=creator", label: "Start the first course" }}
        visual={
          <PreviewFrame caption="Screenshot of the classroom, captured from the running app with example content.">
            <ClassroomPreview />
          </PreviewFrame>
        }
        tone="paper"
      />

      <FeatureSplit
        eyebrow="The room"
        title="The questions belong next to the lessons."
        body={
          <>
            <p>
              A community is not a comment section bolted onto a course. It is where the work gets
              shown, questioned and improved between sessions.
            </p>
            <p className="mt-3">
              Members can find each other, follow a thread and return to the answer later. You can
              be present without answering every message yourself.
            </p>
          </>
        }
        bullets={[
          "A feed with posts, replies and reactions",
          "A member directory with roles and profiles",
          "Categories that keep the useful threads findable",
        ]}
        link={{ href: "/explore", label: "See a community in Explore" }}
        visual={
          <PreviewFrame caption="Screenshot of a community feed, captured from the running app with example content.">
            <CommunityPreview />
          </PreviewFrame>
        }
        tone="indigo"
      />

      <section className="bg-cotton py-20 sm:py-28">
        <div className={marketingContainer}>
          <SectionIntro
            align="left"
            eyebrow="Today's scope"
            title="What you can run now — and what waits."
            description="No surprises after you publish. This is the current release, not a promise about next quarter."
          />
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 sm:p-8">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-emerald-800 uppercase">
                Ready today
              </p>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {liveNow.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-ink-2">
                    <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-6 sm:p-8">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-amber-900 uppercase">
                Payments are not live
              </p>
              <h3 className="mt-3 font-display text-xl font-bold tracking-[-0.02em] text-ink">
                Run the teaching here. Keep selling where you already sell.
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">
                Checkout, payouts and paid access are not part of this release, so The Scenes takes
                no transaction fee and cannot gate a course behind payment. Enrol learners through
                your current channel, then invite them into the room.
              </p>
              <ul className="mt-4 space-y-2">
                {notYet.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-ink-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-amber-600" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href="/help#status"
                className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink underline decoration-amber-300 underline-offset-4 hover:decoration-amber-700"
              >
                Read the current status <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <FaqSection
        title="Before you open the room."
        description="The practical questions creators ask first."
        items={[
          {
            question: "Do I need an audience before I start?",
            answer:
              "No. A first scene can begin with one course and a handful of people you already know. The public page is there when you are ready to share it.",
          },
          {
            question: "Does The Scenes host my live video?",
            answer:
              "No. You schedule the session, add a meeting link and take registrations. The call happens in the video tool you already use, and the event stays with the community.",
          },
          {
            question: "Can I charge for my course?",
            answer:
              "Not through The Scenes today. Payments and payouts are not live. Keep selling through your existing channel and share the course link so people can enrol in the classroom.",
          },
          {
            question: "Who can see my drafts?",
            answer:
              "Drafts stay in your creator workspace. A course, community or event becomes public when you publish it.",
          },
          {
            question: "What happens to my work if I leave?",
            answer:
              "You own what you publish. The platform does not claim ownership of your lessons, posts or resources.",
          },
        ]}
      />

      <FinalCTA
        eyebrow="Start small"
        title="Your first scene can start with one lesson."
        body="Open the workspace, publish the lesson people already ask you for, and invite them in."
        primary={{ href: "/register?role=creator", label: "Open a creator workspace" }}
        secondary={{ href: "/explore", label: "Explore communities" }}
      />
    </PublicShell>
  );
}
