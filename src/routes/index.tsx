import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Compass } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import {
  CategoryStrip,
  CommunityFrontDoorPreview,
  CreatorBand,
  EditorialTiles,
  FaqSection,
  FeatureSplit,
  FinalCTA,
  LessonPathPreview,
  ProductShowcase,
  StageAction,
  StageHero,
} from "@/features/marketing/sections";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Scenes — A home for what you teach" },
      {
        name: "description",
        content:
          "Bring your community, courses and live sessions into one place. The Scenes is an African-first home for practical, creator-led learning.",
      },
      { property: "og:title", content: "The Scenes — A home for what you teach" },
      {
        property: "og:description",
        content:
          "Communities, classrooms and live sessions for people who learn by doing. Free to join.",
      },
    ],
  }),
  component: Home,
});

const categories = [
  "AI & Automation",
  "Design",
  "Web & Product",
  "Business & Freelancing",
  "Content & Media",
  "Data & Analytics",
  "Career & Learning",
] as const;

function Home() {
  return (
    <PublicShell>
      <StageHero
        eyebrow="Built in Africa · open to the world"
        title={
          <>
            A home for what
            <br className="hidden sm:block" /> you teach.
          </>
        }
        description="The Scenes brings your community, courses and live sessions into one place — so people can learn from you, not just watch you."
        actions={
          <>
            <StageAction href="/register?role=creator">
              Start a scene <ArrowRight className="h-4 w-4" />
            </StageAction>
            <StageAction href="/explore" variant="ghost">
              <Compass className="h-4 w-4" /> Explore communities
            </StageAction>
          </>
        }
        footnote="Free to join · no payment setup today"
      >
        <CategoryStrip categories={categories} />
      </StageHero>

      <ProductShowcase />

      <EditorialTiles
        eyebrow="What lives here"
        title={
          <>
            The room, the course,
            <br className="hidden sm:block" /> the calendar.
          </>
        }
        description="Three things every teaching practice needs. On The Scenes they share a home, a member list and a reason to come back."
        items={[
          {
            title: "Community",
            body: "A place to ask, share and be known. Posts, replies, reactions and a member directory, organised by the scene you are in.",
            href: "/explore",
            link: "See communities",
          },
          {
            title: "Classroom",
            body: "A course people can finish. Modules and lessons, resources linked, progress saved and the next step waiting when they return.",
            href: "/become-a-teacher",
            link: "Open a classroom",
          },
          {
            title: "Live sessions",
            body: "A date to show up for. Schedule a session, open registration and put the next date on the community calendar.",
            href: "/become-a-teacher",
            link: "Plan a session",
          },
        ]}
      />

      <FeatureSplit
        eyebrow="Community"
        title="The discussion stays with the work."
        body={
          <>
            <p>
              A community feed can be a front door. In The Scenes it is also the room where the
              course happens: questions between lessons, critique on a draft, a resource saved next
              to the post that needed it.
            </p>
            <p className="mt-3">
              Members can find each other, follow a thread and come back to the answer later. The
              instructor is in the room, not on a stage above it.
            </p>
          </>
        }
        bullets={[
          "Posts with images, links and long-form questions",
          "Replies and reactions that surface the useful answer",
          "A member directory, with the scene each person belongs to",
        ]}
        link={{ href: "/explore", label: "Find a community to join" }}
        visual={<CommunityFrontDoorPreview />}
        note="Screenshot of a public community page in The Scenes, captured from the running app with example content."
      />

      <FeatureSplit
        eyebrow="Learning"
        title="A course with a next step."
        body={
          <>
            <p>
              Modules and lessons keep the sequence intact. Learners can see what they have
              finished, what is linked and exactly where to continue — on a phone, between other
              work.
            </p>
            <p className="mt-3">
              No separate portal, no download. The course sits inside the same community where the
              questions are asked.
            </p>
          </>
        }
        bullets={[
          "Structured modules and lessons",
          "Resources linked where they are needed",
          "Progress saved for every learner",
        ]}
        link={{ href: "/become-a-teacher", label: "See the creator workflow" }}
        visual={<LessonPathPreview />}
        note="Screenshot of a lesson in The Scenes, captured from the running app with example content."
        tone="indigo"
      />

      <CreatorBand />

      <FaqSection />

      <FinalCTA />
    </PublicShell>
  );
}
