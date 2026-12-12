/**
 * Marketing capture showcase — **never rendered by the application**.
 *
 * The public pages show real product screenshots. Those screenshots have to be taken from the
 * running app, and the app's fixture mode deliberately ships an empty catalogue (see
 * `src/data/seed.ts`) so no invented creator, community or course can be mistaken for a real one.
 *
 * This file exists only as the input for `scripts/capture-marketing-shots.ts`, which starts the app
 * in fixture mode, feeds these records to the browser through the dev-only capture hook and writes
 * PNGs into `public/media/shots/`. Nothing in `src/data/seed.ts` changes and no showcase record is
 * ever bundled into a build or served to a visitor.
 *
 * Conventions that keep the captures honest:
 * - the subjects are clearly illustrative (Studio Practice / Lina Mensah), like the rest of the
 *   marketing copy;
 * - no prices, ratings, review counts, testimonials or customer logos are invented here, because the
 *   platform does not take payments yet (ADR-029 / ADR-050);
 * - the faces are generated avatars from DiceBear `notionists` (CC0 1.0), vendored by
 *   `scripts/fetch-showcase-avatars.ts`;
 * - route their `avatarUrl`s through `showcaseAvatar()` so a profile picture never fails to load.
 */
import type {
  Community,
  CommunitySpace,
  Course,
  Creator,
  EventItem,
  Member,
  Module,
  Post,
} from "./types";

/**
 * Portrait for a person in the capture.
 *
 * `scripts/fetch-showcase-avatars.ts` writes the local copies into `public/media/notionists`, so the
 * captures never wait on a third-party API and the public pages stay self-hosted.
 */
export function showcaseAvatar(seed: string): string {
  return `/media/notionists/${seed
    .toLowerCase()
    .replace(/[^a-z]+/g, "-")
    .replace(/^-|-$/g, "")}.png`;
}

/** Public assets are served from the site root, exactly as the marketing pages use them. */
const cover = (name: string) => `/media/${name}`;

/* ------------------------------------------------------------------ people */

const PEOPLE = [
  {
    name: "Lina Mensah",
    role: "Owner" as const,
    headline: "Product designer and mentor, Accra",
    location: "Accra, Ghana",
  },
  {
    name: "Kwame Boateng",
    role: "Admin" as const,
    headline: "Design engineer, ships interfaces weekly",
    location: "Kumasi, Ghana",
  },
  {
    name: "Ama Owusu",
    role: "Moderator" as const,
    headline: "Brand designer working with small teams",
    location: "Lagos, Nigeria",
  },
  {
    name: "Tunde Bello",
    role: "Member" as const,
    headline: "Front-end developer learning interface craft",
    location: "Abuja, Nigeria",
  },
  {
    name: "Sara Nwosu",
    role: "Member" as const,
    headline: "Research generalist moving into product design",
    location: "Enugu, Nigeria",
  },
  {
    name: "Kofi Asante",
    role: "Member" as const,
    headline: "Founder designing his own product",
    location: "Cape Town, South Africa",
  },
  {
    name: "Adjoa Mensah",
    role: "Member" as const,
    headline: "Illustrator widening into interface design",
    location: "Takoradi, Ghana",
  },
  {
    name: "Nana Adjei",
    role: "Member" as const,
    headline: "Motion designer learning layout systems",
    location: "Accra, Ghana",
  },
  {
    name: "Chidi Okoye",
    role: "Member" as const,
    headline: "WordPress builder moving to component systems",
    location: "Port Harcourt, Nigeria",
  },
  {
    name: "Zainab Musa",
    role: "Member" as const,
    headline: "Design lead in a fintech team",
    location: "Kano, Nigeria",
  },
  {
    name: "Thabo Molefe",
    role: "Member" as const,
    headline: "Junior designer looking for structure",
    location: "Gaborone, Botswana",
  },
  {
    name: "Efua Darko",
    role: "Member" as const,
    headline: "Marketing designer learning accessibility",
    location: "Tema, Ghana",
  },
] as const;

const handleFor = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-");

const joinedAt = (index: number) => new Date(Date.UTC(2026, 4, 3 + index)).toISOString();

export const showcaseMembers: Member[] = PEOPLE.map((person, index) => ({
  id: `member-${index + 1}`,
  name: person.name,
  handle: handleFor(person.name),
  role: person.role,
  headline: person.headline,
  bio: `${person.headline}. A member of Studio Practice.`,
  location: person.location,
  avatarUrl: showcaseAvatar(person.name),
  joined: joinedAt(index),
  points: 1420 - index * 74,
  level: Math.max(2, 6 - Math.floor(index / 2)),
  status: "active",
  communities: ["studio-practice"],
  badges: index === 0 ? ["Host"] : index < 3 ? ["Regular"] : [],
  online: index < 4,
}));

/* --------------------------------------------------------------- community */

export const showcaseCreator: Creator = {
  id: "creator-1",
  name: "Lina Mensah",
  handle: "lina-mensah",
  headline: "Product designer. Runs Studio Practice for working designers.",
  bio: "I design products in Accra and teach the part of the job that happens after the first draft.",
  location: "Accra, Ghana",
  verified: true,
  followers: 2840,
  communities: ["studio-practice"],
  expertise: ["Interface design", "Design critique", "Design systems"],
  avatarUrl: showcaseAvatar("Lina Mensah"),
  coverUrl: cover("design-cover.jpg"),
};

const spaces: CommunitySpace[] = [
  { id: "space-feed", name: "Feed", group: "Community", type: "posts", layout: "feed" },
  { id: "space-questions", name: "Questions", group: "Community", type: "posts", layout: "list" },
  { id: "space-classroom", name: "Classroom", group: "Learning", type: "courses", layout: "card" },
  { id: "space-events", name: "Live sessions", group: "Events", type: "events", layout: "list" },
];

export const showcaseCommunity: Community = {
  id: "community-1",
  slug: "studio-practice",
  name: "Studio Practice",
  tagline: "Ship interfaces that hold up under real use.",
  // Kept identical to production semantics: no payments, so nothing is advertised as paid.
  description:
    "A working room for designers who ship: weekly critique, a course on layout and hierarchy, and live teardowns of interfaces that people actually use.",
  categorySlug: "Design",
  creatorHandle: "lina-mensah",
  creatorName: "Lina Mensah",
  creatorHeadline: "Product designer and mentor, Accra",
  creatorLocation: "Accra, Ghana",
  creatorAvatarUrl: showcaseAvatar("Lina Mensah"),
  members: showcaseMembers.length,
  online: 4,
  postsPerWeek: 18,
  rating: 0,
  reviews: 0,
  pricing: { type: "free" },
  privacy: "public",
  languages: ["English"],
  founded: "2026-02-11",
  rules: [
    "Show the work: a screenshot, a number or a link. No vague wins.",
    "Critique the interface, never the person who made it.",
    "Name the trade-off you chose, not only the one you rejected.",
  ],
  highlights: [
    "Weekly critique on Tuesdays",
    "Course: Layout, honesty, hierarchy",
    "Live interface teardowns",
  ],
  iconUrl: cover("design-icon.svg"),
  logoUrl: cover("design-logo.svg"),
  coverUrl: cover("studio-practice-cover.jpg"),
  aboutBody:
    "Studio Practice is a discipline room. Everything here is about the same question: does this screen help someone finish the thing they came to do?",
  accentHue: 246,
  featured: true,
  joined: true,
  spaces,
};

/* ----------------------------------------------------------------- courses */

const lessonsFor = (courseSlug: string, moduleIndex: number, titles: string[]) =>
  titles.map((title, index) => ({
    id: `${courseSlug}-m${moduleIndex}-l${index + 1}`,
    slug: title
      .toLowerCase()
      .replace(/[^a-z]+/g, "-")
      .replace(/^-|-$/g, ""),
    title,
    duration: `${6 + index * 3} min`,
    type: "reading" as const,
    summary: `One page, one decision. ${title}.`,
    body: [
      `This lesson covers ${title.toLowerCase()} with a worked example from a real screen.`,
      "Read it once, then apply it to the interface you are working on today.",
    ],
    resources: [{ label: `${title} — worksheet`, kind: "Link", meta: "Opens in a new tab" }],
    // Free-preview mechanics are not part of the capture, so every lesson is shown as included.
    free: true,
  }));

const layoutModules: Module[] = [
  {
    id: "layout-m1",
    title: "Read the page",
    lessons: lessonsFor("layout-honesty-hierarchy", 1, [
      "Where the eye lands first",
      "Two weights, one accent",
      "Whitespace as a decision",
    ]),
  },
  {
    id: "layout-m2",
    title: "Name the grid",
    lessons: lessonsFor("layout-honesty-hierarchy", 2, [
      "Columns you can explain",
      "Responsive without guessing",
    ]),
  },
  {
    id: "layout-m3",
    title: "Move one thing",
    lessons: lessonsFor("layout-honesty-hierarchy", 3, [
      "The smallest useful change",
      "Re-test with one person",
    ]),
  },
  {
    id: "layout-m4",
    title: "Ship the change",
    lessons: lessonsFor("layout-honesty-hierarchy", 4, [
      "Write the release note",
      "Signals to send per lesson",
    ]),
  },
];

const critiqueModules: Module[] = [
  {
    id: "critique-m1",
    title: "Before the critique",
    lessons: lessonsFor("critique-that-helps", 1, [
      "Say what the screen is for",
      "Bring the trade-off",
    ]),
  },
  {
    id: "critique-m2",
    title: "In the room",
    lessons: lessonsFor("critique-that-helps", 2, [
      "Ask for the kind of feedback you want",
      "Questions before opinions",
    ]),
  },
  {
    id: "critique-m3",
    title: "After the room",
    lessons: lessonsFor("critique-that-helps", 3, ["Decide, then write it down"]),
  },
];

export const showcaseCourses: Course[] = [
  {
    id: "course-layout",
    slug: "layout-honesty-hierarchy",
    communitySlug: "studio-practice",
    title: "Layout, honesty, hierarchy",
    subtitle: "Make the page say what it means, in the order it should be read.",
    description:
      "Four short modules on the decisions that make an interface easy to trust: what the eye reads first, the grid behind it, and the smallest change that fixes a screen.",
    level: "Beginner",
    categorySlug: "Design",
    instructorHandle: "lina-mensah",
    instructorName: "Lina Mensah",
    instructorHeadline: "Product designer and mentor, Accra",
    instructorLocation: "Accra, Ghana",
    instructorBio: "Designs products in Accra and teaches critique the way it happens in studios.",
    instructorAvatarUrl: showcaseAvatar("Lina Mensah"),
    hours: 2.5,
    students: 84,
    rating: 0,
    reviews: 0,
    status: "published",
    price: "included",
    modules: layoutModules,
    outcomes: [
      "Say what a screen is for in one sentence",
      "Choose a type scale you can defend",
      "Fix a broken layout with one change",
    ],
    coverUrl: cover("course-layout-cover.jpg"),
    accentHue: 246,
  },
  {
    id: "course-critique",
    slug: "critique-that-helps",
    communitySlug: "studio-practice",
    title: "Critique that helps",
    subtitle: "Ask for the feedback you can act on, and act on it.",
    description:
      "How to walk into a critique with a question instead of a defence, and leave with one change you can ship this week.",
    level: "Intermediate",
    categorySlug: "Design",
    instructorHandle: "lina-mensah",
    instructorName: "Lina Mensah",
    hours: 1.5,
    students: 41,
    rating: 0,
    reviews: 0,
    status: "published",
    price: "included",
    modules: critiqueModules,
    outcomes: [
      "Frame a critique question",
      "Separate taste from evidence",
      "Leave with one change",
    ],
    coverUrl: cover("course-critique-cover.jpg"),
    accentHue: 288,
  },
  {
    id: "course-systems",
    slug: "design-systems-in-practice",
    communitySlug: "studio-practice",
    title: "Design systems in practice",
    subtitle: "Tokens, components and the maintenance nobody budgets for.",
    description: "A working course on keeping a small design system alive after the launch post.",
    level: "Advanced",
    categorySlug: "Design",
    instructorHandle: "lina-mensah",
    instructorName: "Lina Mensah",
    hours: 3,
    students: 12,
    rating: 0,
    reviews: 0,
    status: "draft",
    price: "included",
    modules: critiqueModules,
    outcomes: ["Name tokens by role", "Keep a changelog"],
    coverUrl: cover("course-systems-cover.jpg"),
    accentHue: 196,
  },
];

/* ------------------------------------------------------------------- posts */

const now = Date.UTC(2026, 10, 12, 9, 0, 0);
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

export const showcasePosts: Post[] = [
  {
    id: "post-1",
    communitySlug: "studio-practice",
    authorId: "member-1",
    category: "Critique",
    title: "Week 03 — bring one unfinished thing",
    body: "This week the room is on the uncertainty in your layout, not the polish. Post the screen you keep reopening and say which decision you are avoiding.",
    createdAt: hoursAgo(5),
    likes: 24,
    pinned: true,
    comments: [
      {
        id: "post-1-c1",
        authorId: "member-2",
        body: "Mine is a settings page where the save button sits half the screen away from the field it saves.",
        createdAt: hoursAgo(4),
        likes: 6,
        replies: [
          {
            id: "post-1-c1-r1",
            authorId: "member-1",
            body: "Bring it Tuesday. Say whether the gap is a decision or an accident of the grid.",
            createdAt: hoursAgo(3),
            likes: 2,
          },
        ],
      },
    ],
  },
  {
    id: "post-2",
    communitySlug: "studio-practice",
    authorId: "member-2",
    category: "Question",
    title: "How do you decide what to cut first?",
    body: "I have three competing calls to action on the same screen and every one of them feels important. What is the actual test?",
    createdAt: hoursAgo(9),
    likes: 18,
    comments: [
      {
        id: "post-2-c1",
        authorId: "member-1",
        body: "Close the covers. Whichever action still makes sense without the words is the primary one. The other two become secondary or move.",
        createdAt: hoursAgo(7),
        likes: 9,
      },
    ],
  },
  {
    id: "post-3",
    communitySlug: "studio-practice",
    authorId: "member-6",
    category: "Build log",
    title: "Rebuilt the onboarding in four screens",
    body: "Cut two screens and moved the focus question to the first one. Support questions dropped the same week because people stopped landing in the wrong place.",
    createdAt: hoursAgo(26),
    likes: 12,
    comments: [],
    attachment: { label: "Onboarding walkthrough", kind: "image", meta: "PNG · 480 KB" },
  },
];

/* ------------------------------------------------------------------ events */

/** A local time on the 18th of this month, so a capture never lands on a month boundary. */
function dayAt(day: number, hour: number) {
  const date = new Date(now);
  date.setDate(day);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

export const showcaseEvents: EventItem[] = [
  {
    id: "event-1",
    slug: "layout-critique",
    communitySlug: "studio-practice",
    title: "Layout critique: the settings screen",
    description:
      "Bring one settings or account screen. We will talk through the grid and the gaps.",
    // Anchored to today so the calendar screenshot always shows the date in its current month.
    start: dayAt(18, 17),
    end: dayAt(18, 18),
    timezone: "GMT",
    hostHandle: "lina-mensah",
    location: "Video call link sent on registration",
    kind: "live",
    attendees: 34,
    capacity: 40,
    accentHue: 246,
  },
];
