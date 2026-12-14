import type { ReactNode } from "react";
import {
  Bell,
  BookOpen,
  Compass,
  Home,
  LayoutGrid,
  Library,
  ListChecks,
  MessageSquareText,
  MessagesSquare,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Users,
} from "lucide-react";
import { Avatar, Badge } from "@/components/ui";
import { CommandPalette, openCommandPalette } from "@/components/command-palette";
import { useMessaging } from "@/features/messaging/store";
import { Brand } from "./public-shell";
import { cn, initials } from "@/lib/utils";
import { useApp } from "@/store/app-store";

type MemberSection =
  | "home"
  | "explore"
  | "learning"
  | "assessments"
  | "discussions"
  | "messages"
  | "notifications"
  | "marketplace"
  | "library"
  | "settings";

const nav = [
  { id: "home" as const, label: "Home", href: "/home", icon: Home },
  { id: "explore" as const, label: "Explore", href: "/explore", icon: Compass },
  { id: "learning" as const, label: "My learning", href: "/my-learning", icon: BookOpen },
  { id: "assessments" as const, label: "Assessments", href: "/assessments", icon: ListChecks },
  {
    id: "discussions" as const,
    label: "Discussions",
    href: "/discussions",
    icon: MessagesSquare,
  },
  { id: "messages" as const, label: "Messages", href: "/messages", icon: MessageSquareText },
  { id: "notifications" as const, label: "Notifications", href: "/notifications", icon: Bell },
  { id: "marketplace" as const, label: "Marketplace", href: "/marketplace", icon: ShoppingBag },
  { id: "library" as const, label: "My library", href: "/library", icon: Library },
];

/** The five destinations kept in the mobile bottom bar; the rest stay in the desktop sidebar. */
const mobileSectionIds = new Set<MemberSection>([
  "home",
  "explore",
  "learning",
  "messages",
  "marketplace",
]);
const mobileNav = nav.filter((item) => mobileSectionIds.has(item.id));

export function MemberShell({ active, children }: { active: MemberSection; children: ReactNode }) {
  const { currentMember, unreadCount, state, dataMode } = useApp();
  const { unreadCount: messageUnread } = useMessaging();
  return (
    <div className="min-h-screen bg-slate-50">
      <CommandPalette />
      <header className="sticky top-0 z-50 h-16 border-b border-slate-200 bg-white">
        <div className="flex h-full items-center gap-4 px-4 sm:px-5">
          <div className="lg:w-[220px]">
            <Brand href="/home" />
          </div>
          <button
            type="button"
            onClick={openCommandPalette}
            className="hidden h-9 max-w-lg flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 hover:border-slate-300 md:flex"
          >
            <Search className="h-4 w-4" /> Search communities, courses and creators{" "}
            <kbd aria-hidden="true" className="ml-auto text-[10px] font-bold text-slate-600">
              Ctrl K
            </kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <a
              href="/dashboard/creator"
              className="hidden h-9 items-center gap-2 rounded-full px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:flex"
            >
              <LayoutGrid className="h-4 w-4" /> Creator workspace
            </a>
            <a
              href="/help#feedback"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Send feedback"
            >
              <Send className="h-[18px] w-[18px]" />
            </a>
            <a
              href="/settings"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              aria-label="Account settings"
            >
              <Settings className="h-[18px] w-[18px]" />
            </a>
            <a
              href="/notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              aria-label={`${unreadCount} unread notifications`}
            >
              <Bell className="h-[18px] w-[18px]" />
              {unreadCount ? (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-clay-600 ring-2 ring-white" />
              ) : null}
            </a>
            <a
              href="/settings"
              aria-label={`${initials(currentMember?.name ?? "Member")} — open your profile`}
            >
              <Avatar name={currentMember?.name ?? "Member"} size={34} online />
            </a>
          </div>
        </div>
      </header>
      <aside className="fixed inset-y-16 left-0 z-30 hidden w-60 border-r border-slate-200 bg-white lg:block">
        <div className="flex h-full flex-col px-3 py-4">
          <nav className="space-y-1" aria-label="Member application">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={active === item.id ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-semibold",
                    active === item.id
                      ? "bg-indigo-50 text-indigo-800"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-950",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  {item.label}
                  {item.id === "notifications" && unreadCount ? (
                    <span className="ml-auto rounded-full bg-clay-600 px-1.5 py-0.5 text-[9px] text-white">
                      {unreadCount}
                    </span>
                  ) : null}
                  {item.id === "messages" && messageUnread ? (
                    <span className="ml-auto rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] text-white">
                      {messageUnread}
                    </span>
                  ) : null}
                </a>
              );
            })}
          </nav>
          <div className="mt-6">
            <p className="px-3 text-[10px] font-bold tracking-[0.14em] text-slate-600 uppercase">
              Your communities
            </p>
            <div className="mt-2 space-y-1">
              {state.joined.length ? (
                state.joined.slice(0, 4).map((slug) => (
                  <a
                    key={slug}
                    href={`/c/${slug}`}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />
                    {slug
                      .split("-")
                      .map((part) => part[0]?.toUpperCase() + part.slice(1))
                      .join(" ")}
                  </a>
                ))
              ) : (
                <p className="px-3 py-2 text-xs leading-5 text-slate-500">
                  You have not joined a scene yet.
                </p>
              )}
            </div>
          </div>
          <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-700" />
              <p className="text-xs font-bold text-slate-900">
                {dataMode === "fixtures" ? "Preview session" : "Your account"}
              </p>
            </div>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">
              {dataMode === "fixtures"
                ? "Activity and progress live only in browser memory."
                : "Learning progress and activity are saved to your account."}
            </p>
            <Badge tone="green" className="mt-2">
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-full bg-current align-middle"
                aria-hidden="true"
              />
              {dataMode === "fixtures" ? "Local state" : "Synced"}
            </Badge>
            <a
              href="/help#feedback"
              className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:text-slate-950"
            >
              <Send className="h-3.5 w-3.5" /> Send feedback
            </a>
          </div>
        </div>
      </aside>
      <main id="main-content" className="pb-20 lg:ml-60 lg:pb-0">
        {children}
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-1 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden"
        aria-label="Mobile application navigation"
      >
        <div className="mx-auto flex max-w-lg justify-around">
          {mobileNav.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={active === item.id ? "page" : undefined}
                className={cn(
                  "flex min-w-[62px] flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-semibold",
                  active === item.id ? "text-indigo-700" : "text-slate-500",
                )}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.id === "messages" && messageUnread ? (
                    <span
                      className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-clay-600 ring-2 ring-white"
                      aria-hidden="true"
                    />
                  ) : null}
                </span>
                <span>
                  {item.id === "notifications" ? "Alerts" : item.label.replace("My ", "")}
                </span>
              </a>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
