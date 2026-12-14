import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Bell,
  CalendarPlus,
  Check,
  Clock3,
  Download,
  ExternalLink,
  MapPin,
  Repeat2,
  Share2,
  Users,
  Video,
} from "lucide-react";
import { CommunityShell } from "@/components/layout/community-shell";
import { Avatar, AvatarStack, Badge, Button, Card, CoverArt, buttonClass } from "@/components/ui";
import { getCreator, getEvent as getFixtureEvent, members } from "@/data/seed";
import type { EventItem } from "@/data/types";
import { toEventItem } from "@/features/events/event-adapter";
import { getEvent, getPublicCommunityEvents } from "@/features/events/events.functions";
import { useEventRsvp } from "@/features/events/use-event-rsvp";
import { loadCatalogForRoute } from "@/features/learning/catalog-loader";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { buildIcsEvent, buildIcsFilename, describeRecurrence, isValidMeetingUrl } from "@/lib/ics";
import { formatDate, formatTime } from "@/lib/utils";
import { useApp, useToast } from "@/store/app-store";

type RsvpState = "going" | "interested" | "waitlist" | "cancelled" | null;

type EventView = {
  id: string;
  slug: string;
  title: string;
  description: string;
  start: string;
  end: string;
  timezone: string;
  kind: EventItem["kind"];
  location: string;
  meetingUrl: string | null;
  attendees: number;
  interested: number;
  capacity: number;
  accentHue: number;
  recurrence?: string;
  reminderEnabled: boolean;
  replay: boolean;
  liveRoom: boolean;
  connected: boolean;
  rsvpState: RsvpState;
  hostHandle: string;
  hostName: string;
  hostLocation: string;
  hostHeadline: string;
  hostAvatarUrl: string | null;
};

export const Route = createFileRoute("/c/$communityId/events/$eventId")({
  loader: async ({ params }) => {
    const catalog = await loadCatalogForRoute();
    const community = catalog.communities.find((item) => item.slug === params.communityId);
    if (!community) throw notFound();
    const mode = await resolveRuntimeDataMode();

    if (mode === "fixtures") {
      const fixture = getFixtureEvent(params.eventId);
      if (!fixture || fixture.communitySlug !== community.slug) throw notFound();
      const host = getCreator(fixture.hostHandle);
      const match = fixture.location.match(/https:\/\/\S+/);
      const event: EventView = {
        id: fixture.id,
        slug: fixture.slug,
        title: fixture.title,
        description: fixture.description,
        start: fixture.start,
        end: fixture.end,
        timezone: fixture.timezone,
        kind: fixture.kind,
        location: fixture.location,
        meetingUrl: match && isValidMeetingUrl(match[0]) ? match[0] : null,
        attendees: fixture.attendees,
        interested: 0,
        capacity: fixture.capacity,
        accentHue: fixture.accentHue,
        ...(fixture.recurrence ? { recurrence: fixture.recurrence } : {}),
        reminderEnabled: Boolean(fixture.reminderEnabled),
        replay: Boolean(fixture.replay),
        liveRoom: Boolean(fixture.liveRoom),
        connected: false,
        rsvpState: null,
        hostHandle: fixture.hostHandle,
        hostName: host?.name ?? "",
        hostLocation: host?.location ?? "",
        hostHeadline: host?.headline ?? "",
        hostAvatarUrl: host?.avatarUrl ?? null,
      };
      return { community, connected: false, event };
    }

    // A member reads the managed event (which includes the meeting link). Anyone else falls back to
    // the public projection, which never carries the meeting link.
    const memberResult = await getEvent({ data: { eventId: params.eventId } });
    let connectedEvent = memberResult.ok ? memberResult.data.event : null;
    if (!connectedEvent) {
      const publicResult = await getPublicCommunityEvents({ data: { communityId: community.id } });
      connectedEvent = publicResult.ok
        ? (publicResult.data.events.find((item) => item.id === params.eventId) ?? null)
        : null;
    }
    if (!connectedEvent) throw notFound();

    const adapted = toEventItem(connectedEvent, community.slug);
    const event: EventView = {
      id: adapted.id,
      slug: adapted.slug,
      title: adapted.title,
      description: adapted.description,
      start: adapted.start,
      end: adapted.end,
      timezone: adapted.timezone,
      kind: adapted.kind,
      location: adapted.location,
      meetingUrl: connectedEvent.meetingUrl,
      attendees: connectedEvent.going,
      interested: connectedEvent.interested,
      capacity: connectedEvent.capacity ?? 0,
      accentHue: adapted.accentHue,
      ...(adapted.recurrence ? { recurrence: adapted.recurrence } : {}),
      reminderEnabled: adapted.reminderEnabled ?? false,
      replay: false,
      liveRoom: false,
      connected: true,
      rsvpState: connectedEvent.me,
      hostHandle: connectedEvent.hostHandle ?? "",
      hostName: connectedEvent.hostName ?? "",
      hostLocation: "",
      hostHeadline: "",
      hostAvatarUrl: null,
    };
    return { community, connected: true, event };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.event.title ?? "Event"} — The Scenes` }],
  }),
  component: EventDetailsPage,
});

function EventDetailsPage() {
  const { community, connected, event } = Route.useLoaderData();
  const { state, toggleRsvp } = useApp();
  const { toast } = useToast();
  const { statuses, pendingId, select } = useEventRsvp(
    connected ? { [event.id]: event.rsvpState } : {},
  );
  const currentRsvp = connected ? (statuses[event.id] ?? event.rsvpState) : null;
  const going = connected ? currentRsvp === "going" : state.rsvps.includes(event.id);
  const waitlisted = connected && currentRsvp === "waitlist";
  const hasCapacity = event.capacity > 0;
  const full = hasCapacity && event.attendees >= event.capacity;
  const pending = pendingId === event.id;
  const [reminder, setReminder] = useState(event.reminderEnabled);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const copyEventLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      toast("Event link copied", url);
    } catch {
      toast("Copy unavailable", `Copy this address manually: ${url}`);
    }
  };

  const meetingUrl = event.meetingUrl;
  const startsAt = new Date(event.start).getTime();
  const rawEndsAt = new Date(event.end).getTime();
  const endsAt =
    Number.isFinite(rawEndsAt) && rawEndsAt > startsAt ? rawEndsAt : startsAt + 2 * 60 * 60 * 1000;
  const joinOpensAt = startsAt - 5 * 60 * 1000;
  const joinWindowOpen = now >= joinOpensAt && now <= endsAt;
  const joinHasEnded = now > endsAt;

  const handleRsvp = () => {
    if (connected) {
      void select(event.id, going ? "cancelled" : "going").catch((error) =>
        toast("RSVP was not saved", error instanceof Error ? error.message : "Please try again."),
      );
      return;
    }
    toggleRsvp(event.id);
    toast(
      going ? "RSVP removed" : "Place reserved locally",
      "No external event service was contacted.",
    );
  };

  const addToCalendar = () => {
    const ics = buildIcsEvent({
      title: event.title,
      description: event.description,
      location: event.location,
      start: event.start,
      end: event.end,
      recurrence: event.recurrence,
      slug: event.slug,
      url: window.location.href,
    });
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const downloadUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = downloadUrl;
    anchor.download = buildIcsFilename(event);
    anchor.click();
    URL.revokeObjectURL(downloadUrl);
    toast(
      "Calendar file generated",
      "The .ics file was created in your browser. No email or calendar provider was contacted.",
    );
  };

  return (
    <CommunityShell community={community} active="calendar">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
          <a
            href={`/c/${community.slug}/calendar`}
            className="text-xs font-semibold text-slate-500 hover:text-indigo-700"
          >
            Calendar / <span className="text-slate-800">{event.title}</span>
          </a>
        </div>
      </div>
      <div className="mx-auto grid max-w-5xl gap-7 px-4 py-7 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <CoverArt
            seed={event.slug}
            hue={event.accentHue}
            rounded="rounded-2xl"
            className="aspect-[16/8]"
            label={event.kind.replace("-", " ")}
          />
          <div className="mt-6 flex flex-wrap gap-2">
            <Badge tone="indigo">{event.kind.replace("-", " ")}</Badge>
            {describeRecurrence(event.recurrence) ? (
              <Badge tone="outline">
                <Repeat2 className="h-3 w-3" /> {describeRecurrence(event.recurrence)}
              </Badge>
            ) : null}
            {event.replay ? (
              <Badge tone="green">Replay available</Badge>
            ) : (
              <Badge tone="outline">Upcoming</Badge>
            )}
          </div>
          <h1 className="mt-4 font-display text-3xl leading-tight font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            {event.title}
          </h1>
          <p className="mt-4 text-[15px] leading-7 text-slate-700">{event.description}</p>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <Card className="flex gap-3 p-4">
              <CalendarPlus className="mt-0.5 h-5 w-5 text-indigo-700" />
              <div>
                <p className="text-xs font-semibold text-slate-500">Date</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{formatDate(event.start)}</p>
              </div>
            </Card>
            <Card className="flex gap-3 p-4">
              <Clock3 className="mt-0.5 h-5 w-5 text-indigo-700" />
              <div>
                <p className="text-xs font-semibold text-slate-500">Time</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatTime(event.start)} · {event.timezone}
                </p>
              </div>
            </Card>
            <Card className="flex gap-3 p-4">
              <MapPin className="mt-0.5 h-5 w-5 text-indigo-700" />
              <div>
                <p className="text-xs font-semibold text-slate-500">Where</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{event.location}</p>
              </div>
            </Card>
            <Card className="flex gap-3 p-4">
              <Users className="mt-0.5 h-5 w-5 text-indigo-700" />
              <div>
                <p className="text-xs font-semibold text-slate-500">Attendance</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {hasCapacity
                    ? `${event.attendees} / ${event.capacity} places`
                    : `${event.attendees} going`}
                </p>
              </div>
            </Card>
          </div>
          <section className="mt-8">
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              About this session
            </h2>
            <div className="mt-3 space-y-4 text-sm leading-7 text-slate-700">
              <p>
                This session belongs to the {community.name} event programme. Members can RSVP and
                keep the event on their own calendar.
              </p>
              <p>
                {connected
                  ? "In-app reminders are sent to attendees 24 hours, 1 hour and 15 minutes before the session. The video room itself is hosted on the provider the creator chose, so joining opens that external meeting link."
                  : "Email reminders and hosted live rooms are not part of this preview."}
              </p>
            </div>
          </section>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
              Your place
            </p>
            <p className="mt-2 font-display text-2xl font-extrabold text-slate-900">
              {event.replay
                ? "Watch replay"
                : waitlisted
                  ? "On the waitlist"
                  : currentRsvp === "interested"
                    ? "Interested"
                    : going
                      ? "You’re going"
                      : full
                        ? "Waitlist"
                        : "Reserve a place"}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {connected
                ? "Your RSVP is saved to your account. No confirmation email is sent yet."
                : "RSVP changes are stored locally and do not send a confirmation email."}
            </p>
            <Button
              className="mt-4 w-full"
              size="lg"
              variant={going ? "secondary" : "primary"}
              disabled={connected ? pending : full && !going}
              onClick={handleRsvp}
            >
              {going ? <Check className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
              {going ? "Going" : full ? (connected ? "Join waitlist" : "Event full") : "RSVP"}
            </Button>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => void copyEventLink()}>
              <Share2 className="h-4 w-4" /> Share event
            </Button>
            <Button variant="secondary" className="mt-2 w-full" onClick={addToCalendar}>
              <Download className="h-4 w-4" /> Add to calendar
            </Button>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
              Reminders &amp; access
            </p>
            {connected ? (
              <>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  In-app reminders are scheduled 24 hours, 1 hour and 15 minutes before the session.
                  Change delivery channels in your notification settings.
                </p>
                {meetingUrl ? (
                  joinWindowOpen ? (
                    <a
                      href={meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${buttonClass("primary", "sm")} mt-3 w-full`}
                    >
                      <Video className="h-4 w-4" /> Join session
                    </a>
                  ) : (
                    <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                      {joinHasEnded
                        ? "This session has ended, so the meeting link is closed."
                        : `Join opens 5 minutes before the ${formatTime(event.start)} start.`}
                    </div>
                  )
                ) : (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                    The host has not added a meeting link yet.
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  Your reminder preference is saved for this visit. Email reminders are coming soon.
                </p>
                <Button
                  variant={reminder ? "secondary" : "primary"}
                  size="sm"
                  className="mt-3 w-full"
                  aria-pressed={reminder}
                  onClick={() => {
                    setReminder((value) => !value);
                    toast(
                      reminder ? "Reminder turned off" : "Reminder set locally",
                      "No email service or calendar provider was contacted.",
                    );
                  }}
                >
                  <Bell className="h-4 w-4" />{" "}
                  {reminder ? "Reminder on · 1 day before" : "Remind me 1 day before"}
                </Button>
                {meetingUrl ? (
                  <a
                    href={meetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Join online
                  </a>
                ) : null}
              </>
            )}
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
              Hosted by
            </p>
            <div className="mt-3 flex items-center gap-3">
              <Avatar
                name={event.hostName || "Community host"}
                src={event.hostAvatarUrl ?? undefined}
                size={44}
                online
              />
              <div>
                {event.hostHandle ? (
                  <a
                    href={`/creators/${event.hostHandle}`}
                    className="text-sm font-bold text-slate-900 hover:text-indigo-700"
                  >
                    {event.hostName || event.hostHandle}
                  </a>
                ) : (
                  <span className="text-sm font-bold text-slate-900">
                    {event.hostName || "Community host"}
                  </span>
                )}
                <p className="text-xs text-slate-500">{event.hostLocation || community.name}</p>
              </div>
            </div>
            {event.hostHeadline ? (
              <p className="mt-3 line-clamp-3 text-xs leading-5 text-slate-600">
                {event.hostHeadline}
              </p>
            ) : null}
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                Attending
              </p>
              <span className="text-xs font-semibold text-slate-500">{event.attendees}</span>
            </div>
            {members.length ? (
              <div className="mt-3">
                <AvatarStack names={members.slice(0, 7).map((member) => member.name)} max={6} />
              </div>
            ) : null}
            <p className="mt-3 text-xs leading-5 text-slate-500">
              {event.attendees} going
              {event.interested ? ` · ${event.interested} interested` : ""}.
            </p>
          </Card>
        </aside>
      </div>
    </CommunityShell>
  );
}
