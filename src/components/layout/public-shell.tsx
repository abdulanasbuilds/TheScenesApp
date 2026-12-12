import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Bell, Menu, Search, X } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { Avatar, buttonClass } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { cn, initials } from "@/lib/utils";
import { useGlobalSearchShortcut } from "@/lib/use-global-search-shortcut";

export function Brand({
  inverted = false,
  compact = false,
  href = "/",
}: {
  inverted?: boolean;
  compact?: boolean;
  /** Home for the current surface. Authenticated shells point this at the member home. */
  href?: string;
}) {
  return (
    <a href={href} className="inline-flex items-center gap-2.5" aria-label="The Scenes home">
      <BrandMark
        className={cn("h-8", inverted ? "text-white" : "text-indigo-700")}
        title={compact ? "The Scenes" : undefined}
      />
      {!compact ? (
        <span
          className={cn(
            "font-display text-[15px] font-extrabold tracking-[-0.01em]",
            inverted ? "text-white" : "text-ink",
          )}
        >
          The Scenes
        </span>
      ) : null}
    </a>
  );
}

const publicLinks = [
  { href: "/explore", label: "Explore" },
  { href: "/become-a-teacher", label: "For creators" },
  { href: "/about", label: "About" },
  { href: "/help", label: "Help" },
];

/** Public header: white, sticky and quiet, the same shell the live public site uses. */
export function PublicHeader({ active }: { active?: string }) {
  const [open, setOpen] = useState(false);
  const { user, currentMember, unreadCount } = useApp();
  useGlobalSearchShortcut();

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-rule bg-white/95 backdrop-blur-sm supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-5 px-5 sm:px-8">
          <Brand />
          <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {publicLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={active === item.href ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-2 text-[14px] font-medium transition-colors",
                  active === item.href
                    ? "bg-paper-2 text-ink"
                    : "text-ink-2 hover:bg-paper-2 hover:text-ink",
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a
              href="/search"
              className="hidden h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper-2 hover:text-ink sm:flex"
              aria-label="Search The Scenes"
            >
              <Search className="h-[17px] w-[17px]" />
            </a>
            {user ? (
              <>
                <a
                  href="/notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper-2 hover:text-ink"
                  aria-label={unreadCount + " unread notifications"}
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {unreadCount ? (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-clay-600 ring-2 ring-white" />
                  ) : null}
                </a>
                <a href="/home" className="rounded-full" aria-label="Open your home">
                  <Avatar name={currentMember?.name ?? user.name} size={34} online />
                </a>
              </>
            ) : (
              <>
                <a
                  href="/login"
                  className="hidden px-3 py-2 text-[14px] font-semibold text-ink-2 transition-colors hover:text-ink sm:block"
                >
                  Log in
                </a>
                <a
                  href="/register"
                  className="inline-flex h-9 items-center rounded-full bg-indigo-700 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-indigo-800 sm:h-10 sm:px-5 sm:text-[14px]"
                >
                  Join free
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-ink-2 hover:bg-paper-2 lg:hidden"
              aria-expanded={open}
              aria-controls="public-mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <div
          id="public-mobile-menu"
          className="fixed inset-x-0 top-16 bottom-0 z-40 overflow-y-auto border-t border-rule bg-white lg:hidden"
        >
          <nav
            className="mx-auto flex max-w-[1200px] flex-col px-5 py-4"
            aria-label="Mobile navigation"
          >
            {publicLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between border-b border-rule py-4 font-display text-2xl font-bold tracking-tight text-ink"
              >
                {item.label}
                <ArrowUpRight className="h-5 w-5 text-muted" />
              </a>
            ))}
            <div className="mt-6 grid gap-3">
              <a
                href="/search"
                className={buttonClass("secondary", "lg")}
                onClick={() => setOpen(false)}
              >
                <Search className="h-4 w-4" /> Search The Scenes
              </a>
              <a
                href="/register"
                className={buttonClass("primary", "lg")}
                onClick={() => setOpen(false)}
              >
                Join free <ArrowUpRight className="h-4 w-4" />
              </a>
              <a
                href="/login"
                className={buttonClass("secondary", "lg")}
                onClick={() => setOpen(false)}
              >
                Log in
              </a>
            </div>
            <p className="mt-8 text-xs leading-5 text-muted">
              A home for what you teach. Communities, courses and live sessions in one place.
            </p>
          </nav>
        </div>
      ) : null}
    </>
  );
}

const footerColumns = [
  {
    title: "Discover",
    links: [
      { href: "/explore", label: "Explore communities" },
      { href: "/search", label: "Search The Scenes" },
      { href: "/explore", label: "Browse by category" },
    ],
  },
  {
    title: "Create",
    links: [
      { href: "/become-a-teacher", label: "For creators" },
      { href: "/register?role=creator", label: "Open a creator workspace" },
      { href: "/dashboard/creator", label: "Creator dashboard" },
      { href: "/register", label: "Create an account" },
    ],
  },
  {
    title: "The Scenes",
    links: [
      { href: "/about", label: "About" },
      { href: "/help", label: "Help centre" },
      { href: "/help#status", label: "What is live" },
      { href: "/help#feedback", label: "Send feedback" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/login", label: "Log in" },
      { href: "/register", label: "Join free" },
      { href: "/my-learning", label: "My learning" },
      { href: "/notifications", label: "Notifications" },
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="border-t border-rule bg-white">
      <div className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8 lg:py-20">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_2.6fr]">
          <div>
            <Brand />
            <p className="mt-4 max-w-xs text-sm leading-6 text-ink-2">
              A home for what you teach. Communities, courses and live sessions for people who learn
              by doing.
            </p>
            <p className="mt-6 text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
              Built in Africa · open to the world
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {footerColumns.map((column) => (
              <div key={column.title}>
                <h2 className="text-[12px] font-bold tracking-[0.12em] text-ink uppercase">
                  {column.title}
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        className="text-[13px] leading-5 text-ink-2 transition-colors hover:text-indigo-700"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-rule pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 The Scenes. Designed for useful knowledge.</p>
          <p>Learn from people doing the work.</p>
        </div>
      </div>
    </footer>
  );
}

export function PublicShell({
  children,
  active,
  className,
}: {
  children: ReactNode;
  active?: string;
  className?: string;
}) {
  return (
    <div className="min-h-screen bg-paper">
      <PublicHeader active={active} />
      <main id="main-content" className={className}>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
