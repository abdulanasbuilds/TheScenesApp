import { cn } from "@/lib/utils";

/*
 * Real product screenshots for the public site.
 *
 * Every image here was captured from this application with `scripts/capture-marketing-shots.ts`,
 * running the real interface with an illustrative community ("Studio Practice", host Lina Mensah).
 * Nothing is a customer account, a testimonial or a fabricated metric, and no control in the frame
 * is interactive: the image is inert, so a visitor never hits a dead button.
 *
 * Re-capture after an interface change with `bun scripts/capture-marketing-shots.ts`.
 */

const SHOTS = {
  feed: {
    src: "/media/shots/feed.jpg",
    // Phone-width capture of the same screen: the pages swap to it below the small breakpoint so a
    // visitor on a phone sees the real mobile layout instead of a shrunken desktop one.
    mobileSrc: "/media/shots/mobile-feed.jpg",
    url: "thescenes.app/c/studio-practice",
    alt: "The Scenes community feed: a pinned critique prompt, a post with an image and a build log, with the community host and house rules beside them.",
  },
  classroom: {
    src: "/media/shots/classroom.jpg",
    mobileSrc: "/media/shots/mobile-classroom.jpg",
    url: "thescenes.app/c/studio-practice/classroom",
    alt: "The Scenes classroom: three courses with level, duration, instructor and progress bars.",
  },
  course: {
    src: "/media/shots/course.jpg",
    url: "thescenes.app/c/studio-practice/classroom/layout-honesty-hierarchy",
    alt: "A course page in The Scenes: outcomes, a four-module curriculum and an enrolment card.",
  },
  lesson: {
    src: "/media/shots/lesson.jpg",
    url: "thescenes.app/c/studio-practice/classroom/…/lesson",
    alt: "A lesson in The Scenes: reading content, a lesson resource and the course curriculum in a side panel.",
  },
  members: {
    src: "/media/shots/members.jpg",
    url: "thescenes.app/c/studio-practice/members",
    alt: "The Scenes member directory: profile cards with role, city, level and points.",
  },
  calendar: {
    src: "/media/shots/calendar.jpg",
    mobileSrc: "/media/shots/mobile-calendar.jpg",
    url: "thescenes.app/c/studio-practice/calendar",
    alt: "The Scenes community calendar: a month grid with scheduled dates and a day panel.",
  },
  landing: {
    src: "/media/shots/landing.jpg",
    mobileSrc: "/media/shots/mobile-landing.jpg",
    url: "thescenes.app/communities/studio-practice",
    alt: "A public community page in The Scenes: cover image, member count, join card and what happens inside.",
  },
  creatorWorkspace: {
    src: "/media/shots/creator-dashboard.jpg",
    url: "thescenes.app/dashboard/creator",
    alt: "The Scenes creator workspace: a quick-start course checklist and a setup checklist with open actions.",
  },
} as const;

type ShotName = keyof typeof SHOTS;

/**
 * A screenshot in a plain browser frame.
 *
 * Flat rather than angled on purpose: at marketing size the interface has to stay readable, and a
 * tilted frame turns the product into decoration. The image is cropped from the top of the captured
 * page and fades out where it ends, because a community page is far taller than a marketing slot.
 * The frame is presentational; captions and honest labels belong to the calling section.
 */
export function AppShot({
  shot,
  className,
  priority = false,
  label,
}: {
  shot: ShotName;
  className?: string;
  priority?: boolean;
  /** One short caption read by assistive technology, when the image is not marked presentational. */
  label?: string;
}) {
  const image = SHOTS[shot];
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-rule bg-white shadow-[0_1px_2px_rgba(15,23,42,0.06),0_18px_44px_-24px_rgba(15,23,42,0.4)]",
        className,
      )}
    >
      {/* A browser bar around a phone capture would be a contradiction, so it is dropped with the
          phone shot. The desktop shots keep it: they are, literally, a page in a browser. */}
      <div
        className={cn(
          "flex items-center gap-1.5 border-b border-rule bg-paper-2 px-3 py-2",
          "mobileSrc" in image && image.mobileSrc ? "max-sm:hidden" : "",
        )}
      >
        <span className="flex gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 rounded-full bg-rule-2" />
          <span className="h-1.5 w-1.5 rounded-full bg-rule-2" />
          <span className="h-1.5 w-1.5 rounded-full bg-rule-2" />
        </span>
        <span className="mx-auto max-w-[70%] truncate rounded-full bg-white px-2.5 py-0.5 text-[10px] text-muted ring-1 ring-rule">
          {image.url}
        </span>
        <span className="w-5" aria-hidden="true" />
      </div>
      <picture>
        {"mobileSrc" in image && image.mobileSrc ? (
          <source media="(max-width: 639px)" srcSet={image.mobileSrc} />
        ) : null}
        <img
          src={image.src}
          alt={label ?? ""}
          width={1280}
          height={960}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          className={cn(
            "block w-full bg-white object-left-top",
            // Shots with a phone capture keep their own proportions; the rest are cropped to a taller
            // frame on a phone so the interface is not squeezed into an unreadable strip.
            "mobileSrc" in image && image.mobileSrc
              ? "max-sm:h-auto"
              : "max-sm:aspect-[4/3] max-sm:object-cover",
          )}
          style={{
            maskImage: "linear-gradient(to bottom, black 0%, black 94%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 94%, transparent 100%)",
          }}
        />
      </picture>
    </div>
  );
}

export function CommunityPreview() {
  return <AppShot shot="feed" />;
}

export function ClassroomPreview() {
  return <AppShot shot="classroom" />;
}

export function LivePreview() {
  return <AppShot shot="calendar" />;
}

export function ProgressPreview() {
  return <AppShot shot="members" />;
}

export function CommunityFrontDoorPreview() {
  return <AppShot shot="landing" />;
}

export function LessonPathPreview() {
  return <AppShot shot="lesson" />;
}

export function CreatorWorkspacePreview() {
  return <AppShot shot="creatorWorkspace" />;
}

export function CoursePreview() {
  return <AppShot shot="course" />;
}
