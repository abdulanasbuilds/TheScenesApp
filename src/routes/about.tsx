import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Compass } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import {
  DarkStatement,
  FaqSection,
  FinalCTA,
  LightAction,
  LightHero,
  PrincipleGrid,
  SectionIntro,
  StatusLedger,
  marketingContainer,
} from "@/features/marketing/sections";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — The Scenes" },
      {
        name: "description",
        content:
          "The Scenes is an African-first platform for practical learning, focused communities and creator-led education. Here is what we are building, and what is live today.",
      },
      { property: "og:title", content: "About — The Scenes" },
      {
        property: "og:description",
        content:
          "A home for people who learn by doing. What The Scenes is, why it exists and what is live today.",
      },
    ],
  }),
  component: AboutPage,
});

const principles = [
  {
    index: "01",
    title: "Practical before polished",
    body: "A lesson earns its place by helping someone do the work. Production quality matters, but it is not the point.",
  },
  {
    index: "02",
    title: "Mobile is the first screen",
    body: "The classroom has to work on an ordinary phone, on an ordinary connection, without an app store detour.",
  },
  {
    index: "03",
    title: "African first, not African only",
    body: "We design from the context we know: local trust, direct channels and variable bandwidth. The same rooms are open to the world.",
  },
  {
    index: "04",
    title: "Honest about the unfinished",
    body: "Payments, the marketplace and push delivery are not live. We would rather say so than dress a roadmap up as a release.",
  },
] as const;

const audience = [
  {
    title: "Practitioners with something to teach",
    body: "Designers, developers, marketers, operators and makers who already answer the same questions in DMs and group chats.",
  },
  {
    title: "Learners who need the next step",
    body: "People who are tired of collecting tutorials and want a sequence, a room to ask in and a reason to finish.",
  },
  {
    title: "Communities that outgrew a group chat",
    body: "Organisers holding a practice together across scattered threads, spreadsheets and calendar links.",
  },
] as const;

function AboutPage() {
  return (
    <PublicShell active="/about">
      <LightHero
        eyebrow="About The Scenes"
        title={
          <>
            Useful knowledge
            <br className="hidden sm:block" /> deserves a real room.
          </>
        }
        description="The Scenes is an African-first platform for learning, teaching and focused communities. It exists so practitioners can teach what they actually do — and learners can apply it."
        actions={
          <>
            <LightAction href="/explore">
              Explore The Scenes <Compass className="h-4 w-4" />
            </LightAction>
            <LightAction href="/become-a-teacher" variant="secondary">
              For creators <ArrowRight className="h-4 w-4" />
            </LightAction>
          </>
        }
      />

      <section className="bg-paper py-20 sm:py-28">
        <div className={marketingContainer}>
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
            <SectionIntro
              align="left"
              eyebrow="Why we exist"
              title="Built for the people doing the work."
            />
            <div className="max-w-2xl space-y-4 text-[15px] leading-7 text-ink-2">
              <p className="text-lg leading-8 text-ink">
                Most online learning is built around watching. You watch a video, a launch, someone
                else&apos;s results. The Scenes is built around doing: asking the question in the
                room, finishing the lesson, showing up to the session.
              </p>
              <p>
                We started in Africa, where the phone is the first computer and WhatsApp is the
                first classroom. The product is designed mobile-first, for variable bandwidth and
                for creators who already teach through social channels and direct messages.
              </p>
              <p>
                That does not make it a local product. The same room works for a designer in Accra,
                a developer in Nairobi and a cohort spread across three time zones.
              </p>
              <p>
                The Scenes is not a marketplace, a video host or a payments company. It is the place
                where a teaching practice lives between the posts: the discussion, the course, the
                calendar and the people.
              </p>
            </div>
          </div>
        </div>
      </section>

      <DarkStatement
        eyebrow="The standard"
        title="If it does not help someone do the work, it is decoration."
        body="We use the same test for every screen: does this make the next useful action clearer? That is why the classroom has a next lesson, the community has a member list and the event has a registration — not just a countdown."
      />

      <section className="bg-cotton py-20 sm:py-28">
        <div className={marketingContainer}>
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <SectionIntro
              align="left"
              eyebrow="How we build"
              title="Four rules we keep coming back to."
            />
            <p className="max-w-md text-sm leading-6 text-ink-2 lg:justify-self-end">
              These are constraints, not slogans. They decide what ships and what waits.
            </p>
          </div>
          <div className="mt-12">
            <PrincipleGrid items={principles} />
          </div>
        </div>
      </section>

      <section className="bg-paper py-20 sm:py-28">
        <div className={marketingContainer}>
          <SectionIntro
            eyebrow="Straight answers"
            title="What is live today."
            description="A platform is defined by what it actually does. This is the current state, not the roadmap."
          />
          <div className="mt-10">
            <StatusLedger
              live={{
                title: "Live now",
                items: [
                  "Communities with posts, replies, reactions and a member directory",
                  "Courses with modules, lessons, linked resources and saved progress",
                  "Events with schedules and registration",
                  "Explore, categories and search across published communities",
                  "Profiles, points, levels and leaderboards",
                  "Installable web app and in-app notifications",
                ],
              }}
              notLive={{
                title: "Not live yet",
                items: [
                  "Payments, checkout and creator payouts",
                  "Marketplace products and entitlements",
                  "Native live video hosting",
                  "Push notification delivery to devices",
                  "Native iOS and Android apps",
                ],
              }}
            />
          </div>
          <p className="mx-auto mt-6 max-w-2xl text-center text-xs leading-5 text-muted">
            The Help centre is the canonical status page for availability.{" "}
            <a href="/help#status" className="font-semibold text-indigo-700 hover:text-indigo-900">
              Read the current status
            </a>
            .
          </p>
        </div>
      </section>

      <section className="bg-cotton py-20 sm:py-28">
        <div className={marketingContainer}>
          <SectionIntro
            align="left"
            eyebrow="Who it is for"
            title="Three people we keep in mind."
            description="If a decision works for all three, it is probably the right one."
          />
          <div className="mt-12 grid gap-10 border-t border-rule pt-8 md:grid-cols-3 md:gap-8">
            {audience.map((item, index) => (
              <div
                key={item.title}
                className="border-rule md:border-l md:pl-8 md:first:border-l-0 md:first:pl-0"
              >
                <span className="font-mono text-[11px] font-semibold tracking-[0.16em] text-indigo-700">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-4 font-display text-lg font-bold tracking-[-0.02em] text-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-ink-2">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <FaqSection
        title="The questions worth asking us."
        description="If something here is still unclear, the Help centre has more detail — or send us a note."
        items={[
          {
            question: "Who owns the content a creator publishes?",
            answer:
              "The creator does. Publishing a community or course does not transfer ownership of the work.",
          },
          {
            question: "Is The Scenes only for African creators?",
            answer:
              "No. It is designed from an African context and open to anyone. The defaults favour mobile use and low-bandwidth access.",
          },
          {
            question: "How does The Scenes make money?",
            answer:
              "Payments are not live, so there is no creator revenue share to describe yet. The commercial model will be stated plainly before anyone is asked to pay.",
          },
          {
            question: "Can I report a problem or suggest a change?",
            answer:
              "Yes. The Help centre has a feedback form that goes to the team. Do not include passwords or private credentials.",
          },
        ]}
      />

      <FinalCTA
        eyebrow="The room is open"
        title="Come for the lesson. Stay for the room."
        body="Join a community, finish a course, or open the first scene of your own."
        primary={{ href: "/register", label: "Join free" }}
        secondary={{ href: "/explore", label: "Explore communities" }}
      />
    </PublicShell>
  );
}
