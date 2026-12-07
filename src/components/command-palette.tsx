/* eslint-disable react-refresh/only-export-components -- this module intentionally exports the
   `openCommandPalette` helper alongside the palette component so shells can trigger it. */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import {
  Bell,
  BookOpen,
  CalendarDays,
  Compass,
  Home,
  LayoutDashboard,
  MessageSquareText,
  Search,
  Settings,
  ShoppingBag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/app-store";

/**
 * Window event used to open the palette without prop drilling between shells and the header.
 * The shell header button and any other trigger dispatch this; the mounted palette listens.
 */
export const COMMAND_PALETTE_EVENT = "scenes:command";

/** Opens the global command palette from anywhere in the authenticated app. SSR-safe no-op. */
export function openCommandPalette() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(COMMAND_PALETTE_EVENT));
}

// Stable snapshot helpers: `false` on the server and during hydration, `true` once on the client.
// This lets the portal render only after hydration without a setState-in-effect.
const subscribeNever = () => () => {};
const getMountedSnapshot = () => true;
const getServerSnapshot = () => false;

type PaletteItem = {
  id: string;
  label: string;
  group: string;
  href: string;
  icon: LucideIcon;
  hint?: string;
  keywords?: string;
};

type PaletteSection = {
  title: string;
  items: PaletteItem[];
  start: number;
};

const DESTINATIONS: readonly PaletteItem[] = [
  { id: "home", label: "Home", group: "Go to", href: "/home", icon: Home, keywords: "feed start" },
  {
    id: "explore",
    label: "Explore",
    group: "Go to",
    href: "/explore",
    icon: Compass,
    keywords: "discover catalogue browse",
  },
  {
    id: "my-learning",
    label: "My Learning",
    group: "Go to",
    href: "/my-learning",
    icon: BookOpen,
    keywords: "courses progress enrolled",
  },
  {
    id: "search",
    label: "Search",
    group: "Go to",
    href: "/search",
    icon: Search,
    keywords: "find query",
  },
  {
    id: "marketplace",
    label: "Marketplace",
    group: "Go to",
    href: "/marketplace",
    icon: ShoppingBag,
    keywords: "products store",
  },
  {
    id: "notifications",
    label: "Notifications",
    group: "Go to",
    href: "/notifications",
    icon: Bell,
    keywords: "alerts inbox",
  },
  {
    id: "settings",
    label: "Settings",
    group: "Go to",
    href: "/settings",
    icon: Settings,
    keywords: "account profile preferences",
  },
  {
    id: "creator-dashboard",
    label: "Creator dashboard",
    group: "Dashboard",
    href: "/dashboard/creator",
    icon: LayoutDashboard,
    keywords: "workspace overview",
  },
  {
    id: "community-dashboard",
    label: "Community dashboard",
    group: "Dashboard",
    href: "/dashboard/community",
    icon: MessageSquareText,
    keywords: "moderation posts",
  },
  {
    id: "events-dashboard",
    label: "Events dashboard",
    group: "Dashboard",
    href: "/dashboard/events",
    icon: CalendarDays,
    keywords: "schedule sessions live",
  },
];

/**
 * Global navigation command palette for the authenticated shells.
 *
 * Opens on Ctrl/Cmd+K or via `openCommandPalette()`. Arrow keys move the active item, Enter
 * navigates, Escape closes, and typing filters the destination, community and course lists.
 */
export function CommandPalette() {
  const router = useRouter();
  const { communities, courses } = useApp();
  const mounted = useSyncExternalStore(subscribeNever, getMountedSnapshot, getServerSnapshot);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const openWithReset = () => {
      setQuery("");
      setActiveIndex(0);
      setOpen(true);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || (!event.metaKey && !event.ctrlKey)) return;
      event.preventDefault();
      openWithReset();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(COMMAND_PALETTE_EVENT, openWithReset);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(COMMAND_PALETTE_EVENT, openWithReset);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  const { sections, flat } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = (value: string, keywords?: string) =>
      needle.length === 0 ||
      value.toLowerCase().includes(needle) ||
      (keywords ? keywords.toLowerCase().includes(needle) : false);

    const base = DESTINATIONS.filter((item) => matches(item.label, item.keywords));

    const communityItems: PaletteItem[] = communities
      .filter((community) => matches(community.name))
      .slice(0, 8)
      .map((community) => ({
        id: `community-${community.slug}`,
        label: community.name,
        group: "Communities",
        href: `/c/${community.slug}`,
        icon: Users,
        hint: community.tagline,
      }));

    const courseItems: PaletteItem[] = courses
      .filter((course) => matches(course.title))
      .slice(0, 8)
      .map((course) => ({
        id: `course-${course.slug}`,
        label: course.title,
        group: "Courses",
        href: `/c/${course.communitySlug}/classroom/${course.slug}`,
        icon: BookOpen,
        hint: course.instructorName ?? undefined,
      }));

    const grouped = [
      { title: "Go to", items: base.filter((item) => item.group === "Go to") },
      { title: "Dashboard", items: base.filter((item) => item.group === "Dashboard") },
      { title: "Communities", items: communityItems },
      { title: "Courses", items: courseItems },
    ].filter((section) => section.items.length > 0);

    const withStarts: PaletteSection[] = grouped.map((section, index) => ({
      ...section,
      start: grouped.slice(0, index).reduce((total, previous) => total + previous.items.length, 0),
    }));

    return { sections: withStarts, flat: withStarts.flatMap((section) => section.items) };
  }, [query, communities, courses]);

  const safeActiveIndex = flat.length ? Math.min(activeIndex, flat.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    document.getElementById(`command-option-${safeActiveIndex}`)?.scrollIntoView({
      block: "nearest",
    });
  }, [open, safeActiveIndex]);

  if (!mounted || !open) return null;

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    setOpen(false);
    void router.navigate({ href: item.href });
  };

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flat.length) setActiveIndex((safeActiveIndex + 1) % flat.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flat.length) setActiveIndex((safeActiveIndex - 1 + flat.length) % flat.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(flat[safeActiveIndex]);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex justify-center bg-slate-950/40 px-4 pt-[10vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={onDialogKeyDown}
        className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search destinations, communities and courses"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? `command-option-${safeActiveIndex}` : undefined}
            className="h-12 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd
            aria-hidden="true"
            className="hidden shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 sm:block"
          >
            Esc
          </kbd>
        </div>

        <div
          id="command-palette-list"
          role="listbox"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {flat.length ? (
            sections.map((section) => (
              <div key={section.title} className="mb-1">
                <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  {section.title}
                </p>
                {section.items.map((item, itemIndex) => {
                  const index = section.start + itemIndex;
                  const active = index === safeActiveIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      id={`command-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => choose(item)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm",
                        active
                          ? "bg-indigo-50 text-indigo-900"
                          : "text-slate-700 hover:bg-slate-50 hover:text-slate-900",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-indigo-700" : "text-slate-400",
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-semibold">{item.label}</span>
                      {item.hint ? (
                        <span className="hidden max-w-[45%] truncate text-xs text-slate-400 sm:block">
                          {item.hint}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          ) : (
            <p className="px-3 py-8 text-center text-sm text-slate-500">
              No results for “{query.trim()}”.
            </p>
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-slate-200 px-3.5 py-2 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-slate-200 px-1 py-0.5 font-bold">↑</kbd>
            <kbd className="rounded border border-slate-200 px-1 py-0.5 font-bold">↓</kbd>
            to navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-slate-200 px-1 py-0.5 font-bold">↵</kbd>
            to open
          </span>
          <span className="ml-auto hidden sm:block">The Scenes</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
