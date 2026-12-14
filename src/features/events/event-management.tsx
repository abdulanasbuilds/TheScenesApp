import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock3,
  Copy,
  MapPin,
  Pencil,
  Plus,
  Radio,
  Repeat2,
  Search,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  Field,
  Input,
  Modal,
  Progress,
  Select,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  buttonClass,
} from "@/components/ui";
import { getCreatorWorkspace } from "@/features/creator/creator.functions";
import {
  RECURRENCE_OPTIONS,
  describeRecurrence,
  isValidMeetingUrl,
  parseRecurrence,
  type RecurrenceKind,
} from "@/lib/ics";
import { cn, formatCompact, formatDate, formatTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { ConnectedEvent, EventMutationResult } from "./contracts";
import { EVENT_PROVIDER_LABELS, SELECTABLE_EVENT_PROVIDERS } from "./contracts";
import {
  createEvent,
  deleteEvent,
  getCommunityEvents,
  saveLiveSession,
  setLiveSessionStatus,
  updateEvent,
} from "./events.functions";

type ConnectedStatus = ConnectedEvent["status"];

const statusTone: Record<ConnectedStatus, "green" | "slate" | "clay" | "amber"> = {
  draft: "amber",
  scheduled: "green",
  live: "clay",
  completed: "slate",
  cancelled: "clay",
};

const statusLabels: Record<ConnectedStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  live: "Live now",
  completed: "Completed",
  cancelled: "Cancelled",
};

const kindLabels: Record<ConnectedEvent["kind"], string> = {
  live: "Live session",
  workshop: "Workshop",
  "office-hours": "Office hours",
  meetup: "Meetup",
};

const kindIcons: Record<ConnectedEvent["kind"], typeof Video> = {
  live: Video,
  workshop: Radio,
  "office-hours": Users,
  meetup: MapPin,
};

function toDateInput(value: string) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toTimeInput(value: string) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultDateInput() {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function resolvedTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * The connected event manager.
 *
 * Events are real records: this reads them from the caller's community through the same server
 * functions the member surfaces use, and every write goes through a caller-bound database command.
 * There is no draft state in the database, so the tabs mirror the stored statuses
 * (`scheduled` / `completed` / `cancelled`) instead of inventing a local preview lifecycle.
 */
export function EventManagementConnected() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState<string | null>(null);
  const [communityId, setCommunityId] = useState<string | null>(null);
  const [communitySlug, setCommunitySlug] = useState("");
  const [communityName, setCommunityName] = useState("");
  const [events, setEvents] = useState<ConnectedEvent[]>([]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [tab, setTab] = useState<ConnectedStatus>("scheduled");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ConnectedEvent | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ConnectedEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConnectedEvent | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFatal(null);
    const workspace = await getCreatorWorkspace({ data: {} });
    if (!workspace.ok) {
      setFatal(workspace.error.message);
      setLoading(false);
      return;
    }
    const current = workspace.data.community;
    if (!current) {
      setCommunityId(null);
      setCommunitySlug("");
      setCommunityName("");
      setEvents([]);
      setLoading(false);
      return;
    }
    setCommunityId(current.id);
    setCommunitySlug(current.slug);
    setCommunityName(current.name);
    const list = await getCommunityEvents({ data: { communityId: current.id } });
    if (!list.ok) {
      setFatal(list.error.message);
      setLoading(false);
      return;
    }
    setEvents([...list.data.events]);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const counts = useMemo(
    () => ({
      draft: events.filter((event) => event.status === "draft").length,
      scheduled: events.filter((event) => event.status === "scheduled").length,
      live: events.filter((event) => event.status === "live").length,
      completed: events.filter((event) => event.status === "completed").length,
      cancelled: events.filter((event) => event.status === "cancelled").length,
    }),
    [events],
  );

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return events.filter((event) => {
      const queryMatch =
        !normalized ||
        `${event.title} ${event.description} ${event.location ?? ""}`
          .toLowerCase()
          .includes(normalized);
      const kindMatch = kind === "all" || event.kind === kind;
      return event.status === tab && queryMatch && kindMatch;
    });
  }, [events, kind, query, tab]);

  const scheduledEvents = events.filter((event) => event.status === "scheduled");
  const going = scheduledEvents.reduce((sum, event) => sum + event.going, 0);
  const seats = scheduledEvents.reduce((sum, event) => sum + (event.capacity ?? 0), 0);
  const fill = seats ? Math.min(100, Math.round((going / seats) * 100)) : 0;

  const runAction = useCallback(
    async (
      eventId: string,
      action: () => Promise<{ ok: boolean; error?: { message: string } }>,
      success: string,
      description?: string,
    ) => {
      setBusyId(eventId);
      try {
        const result = await action();
        if (!result.ok) {
          toast("Could not save your changes", result.error?.message ?? "Please try again.");
          return false;
        }
        toast(success, description);
        await load();
        return true;
      } finally {
        setBusyId(null);
      }
    },
    [load, toast],
  );

  const changeStatus = useCallback(
    (
      event: ConnectedEvent,
      status: ConnectedEvent["status"],
      success: string,
      description?: string,
    ) =>
      runAction(
        event.id,
        () => setLiveSessionStatus({ data: { sessionId: event.id, status } }),
        success,
        description,
      ),
    [runAction],
  );

  const copyLink = async (event: ConnectedEvent) => {
    const url = `${window.location.origin}/c/${communitySlug}/events/${event.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Event link copied", url);
    } catch {
      toast("Could not copy automatically", url);
    }
  };

  if (loading) {
    return (
      <CreatorShell active="events">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <Card className="flex items-center justify-center gap-3 p-10 text-sm text-slate-500">
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-700"
              aria-hidden="true"
            />
            Loading your events…
          </Card>
        </div>
      </CreatorShell>
    );
  }

  if (fatal) {
    return (
      <CreatorShell active="events">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <Card className="p-8">
            <EmptyState
              type="error"
              icon={<AlertTriangle className="h-5 w-5" />}
              title="We could not load your events"
              description={fatal}
              action={
                <Button variant="secondary" onClick={() => void load()}>
                  Try again
                </Button>
              }
            />
          </Card>
        </div>
      </CreatorShell>
    );
  }

  if (!communityId) {
    return (
      <CreatorShell active="events">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
            <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
              Live and scheduled
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
              Events
            </h1>
          </div>
        </section>
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
          <Card className="p-6 sm:p-8">
            <EmptyState
              icon={<CalendarDays className="h-5 w-5" />}
              title="Create your community first"
              description="Events are scheduled inside a community. Set up your community, then come back to plan your first session."
              action={
                <a href="/dashboard/creator" className={buttonClass("primary", "md")}>
                  Open creator home
                </a>
              }
            />
          </Card>
        </div>
      </CreatorShell>
    );
  }

  return (
    <CreatorShell active="events">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                  Live and scheduled
                </p>
                <Badge tone="green">
                  <Check className="h-3 w-3" /> Live
                </Badge>
              </div>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Events
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Schedule sessions for {communityName} and keep them in front of members. RSVPs and
                attendance counts update live as members respond.
              </p>
            </div>
            <Button onClick={() => setCreateOpen(true)}>
              <CalendarPlus className="h-4 w-4" /> New event
            </Button>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Upcoming" value={counts.scheduled} hint="Scheduled and visible to members" />
          <Stat label="Going" value={formatCompact(going)} hint="RSVPs across upcoming events" />
          <Stat
            label="Seat fill"
            value={`${fill}%`}
            hint={seats ? `${formatCompact(seats)} seats in total` : "No capacity limits set"}
          />
          <Stat label="Cancelled" value={counts.cancelled} hint="Removed from the calendar" />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <label htmlFor="connected-event-search" className="sr-only">
              Search events
            </label>
            <Input
              id="connected-event-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search event title, description or venue"
              className="pl-9"
            />
          </div>
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            className="w-44"
            aria-label="Filter events by kind"
          >
            <option value="all">All event types</option>
            <option value="live">Live session</option>
            <option value="workshop">Workshop</option>
            <option value="office-hours">Office hours</option>
            <option value="meetup">Meetup</option>
          </Select>
        </div>
        <div className="mt-5">
          <Tabs value={tab} onValueChange={(value) => setTab(value as ConnectedStatus)}>
            <TabsList>
              <TabsTrigger value="scheduled">Upcoming ({counts.scheduled})</TabsTrigger>
              <TabsTrigger value="live">Live now ({counts.live})</TabsTrigger>
              <TabsTrigger value="draft">Drafts ({counts.draft})</TabsTrigger>
              <TabsTrigger value="completed">Past ({counts.completed})</TabsTrigger>
              <TabsTrigger value="cancelled">Cancelled ({counts.cancelled})</TabsTrigger>
            </TabsList>
            <TabsContent value={tab}>
              <Card className="mt-4 overflow-hidden">
                {visible.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[920px] text-left text-sm">
                      <thead className="bg-slate-50 text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                        <tr>
                          <th scope="col" className="px-4 py-2.5">
                            Event
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            When
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Host
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Attendance
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Status
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visible.map((event) => {
                          const KindIcon = kindIcons[event.kind];
                          const recurrenceLabel = describeRecurrence(event.recurrence ?? undefined);
                          const fillPercent = event.capacity
                            ? Math.min(100, Math.round((event.going / event.capacity) * 100))
                            : 0;
                          const pending = busyId === event.id;
                          return (
                            <tr key={event.id} className="hover:bg-slate-50">
                              <td className="max-w-80 px-4 py-3">
                                <div className="flex items-start gap-2">
                                  <KindIcon
                                    className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600"
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-slate-900">
                                      {event.title}
                                    </p>
                                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                      <span>{kindLabels[event.kind]}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">
                                        {event.location ?? EVENT_PROVIDER_LABELS[event.provider]}
                                      </span>
                                      {event.provider !== "external" ? (
                                        <Badge tone="indigo">
                                          {EVENT_PROVIDER_LABELS[event.provider]}
                                        </Badge>
                                      ) : null}
                                      {event.visibility === "members" ? (
                                        <Badge tone="slate">Members only</Badge>
                                      ) : null}
                                      {recurrenceLabel ? (
                                        <Badge tone="indigo">
                                          <Repeat2 className="h-3 w-3" /> {recurrenceLabel}
                                        </Badge>
                                      ) : null}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-semibold text-slate-900">
                                  {formatDate(event.startAt)}
                                </p>
                                <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                                  <Clock3 className="h-3 w-3" />
                                  {formatTime(event.startAt)}
                                  {event.endAt ? `–${formatTime(event.endAt)}` : ""}{" "}
                                  {event.timezone}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <p className="text-sm font-semibold text-slate-900">
                                  {event.hostHandle ? `@${event.hostHandle}` : "No host assigned"}
                                </p>
                                <p className="text-xs text-slate-500">{communityName}</p>
                              </td>
                              <td className="w-40 px-4 py-3">
                                <p className="text-xs font-semibold tabular-nums text-slate-700">
                                  {event.capacity
                                    ? `${event.going} / ${event.capacity}`
                                    : `${event.going} going`}
                                </p>
                                {event.capacity ? (
                                  <Progress value={fillPercent} className="mt-1.5 h-1.5" />
                                ) : null}
                              </td>
                              <td className="px-4 py-3">
                                <Badge tone={statusTone[event.status]}>
                                  {event.status === "scheduled" ? (
                                    <Check className="h-3 w-3" />
                                  ) : null}
                                  {event.status === "cancelled" ? (
                                    <AlertTriangle className="h-3 w-3" />
                                  ) : null}
                                  {statusLabels[event.status]}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <Dropdown>
                                  <DropdownTrigger asChild>
                                    <button
                                      type="button"
                                      disabled={pending}
                                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                                      aria-label={`Manage ${event.title}`}
                                    >
                                      {pending ? "Saving…" : "Manage"}
                                    </button>
                                  </DropdownTrigger>
                                  <DropdownContent>
                                    <DropdownItem onSelect={() => setEditing(event)}>
                                      <Pencil className="h-4 w-4" /> Edit event
                                    </DropdownItem>
                                    <DropdownItem onSelect={() => void copyLink(event)}>
                                      <Copy className="h-4 w-4" /> Copy event link
                                    </DropdownItem>
                                    <DropdownSeparator />
                                    {event.status === "draft" && event.meetingUrl ? (
                                      <DropdownItem
                                        onSelect={() =>
                                          void changeStatus(
                                            event,
                                            "scheduled",
                                            "Session published",
                                            "Members can now see it on the calendar.",
                                          )
                                        }
                                      >
                                        <CalendarPlus className="h-4 w-4" /> Publish session
                                      </DropdownItem>
                                    ) : null}
                                    {event.status === "scheduled" ? (
                                      <DropdownItem
                                        onSelect={() =>
                                          void changeStatus(
                                            event,
                                            "live",
                                            "Session is live",
                                            "Members can join from the session page.",
                                          )
                                        }
                                      >
                                        <Radio className="h-4 w-4" /> Go live now
                                      </DropdownItem>
                                    ) : null}
                                    {event.status === "live" ? (
                                      <DropdownItem
                                        onSelect={() =>
                                          void changeStatus(
                                            event,
                                            "completed",
                                            "Session ended",
                                            "It moves to your past events.",
                                          )
                                        }
                                      >
                                        <Check className="h-4 w-4" /> End session
                                      </DropdownItem>
                                    ) : null}
                                    {(event.status === "completed" ||
                                      event.status === "cancelled") &&
                                    event.meetingUrl ? (
                                      <DropdownItem
                                        onSelect={() =>
                                          void changeStatus(
                                            event,
                                            "scheduled",
                                            "Session moved to upcoming",
                                            "It is visible on the member calendar again.",
                                          )
                                        }
                                      >
                                        <CalendarDays className="h-4 w-4" /> Move to upcoming
                                      </DropdownItem>
                                    ) : null}
                                    {event.status === "scheduled" || event.status === "live" ? (
                                      <DropdownItem
                                        onSelect={() =>
                                          void changeStatus(
                                            event,
                                            "draft",
                                            "Session moved to draft",
                                            "It is hidden from the member calendar.",
                                          )
                                        }
                                      >
                                        <Pencil className="h-4 w-4" /> Move to draft
                                      </DropdownItem>
                                    ) : null}
                                    {event.status === "scheduled" || event.status === "live" ? (
                                      <DropdownItem onSelect={() => setCancelTarget(event)}>
                                        <AlertTriangle className="h-4 w-4" /> Cancel event
                                      </DropdownItem>
                                    ) : null}
                                    <DropdownSeparator />
                                    <DropdownItem onSelect={() => setDeleteTarget(event)}>
                                      <Trash2 className="h-4 w-4" /> Delete event
                                    </DropdownItem>
                                  </DropdownContent>
                                </Dropdown>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    type="filtered"
                    icon={<CalendarDays className="h-5 w-5" />}
                    title={
                      tab === "cancelled"
                        ? "No cancelled events"
                        : tab === "completed"
                          ? "No past events yet"
                          : "No upcoming events"
                    }
                    description={
                      query || kind !== "all"
                        ? "Clear the search or event-type filter to see the rest of the calendar."
                        : tab === "scheduled"
                          ? "Create an event to plan the next session for your members."
                          : "Nothing has reached this state yet."
                    }
                    action={
                      query || kind !== "all" ? (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setQuery("");
                            setKind("all");
                          }}
                        >
                          Reset filters
                        </Button>
                      ) : tab === "scheduled" ? (
                        <Button variant="secondary" onClick={() => setCreateOpen(true)}>
                          <Plus className="h-4 w-4" /> New event
                        </Button>
                      ) : undefined
                    }
                  />
                )}
              </Card>
            </TabsContent>
          </Tabs>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
          <p className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            In-app reminders are scheduled 24 h, 1 h and 15 min before each published session and
            are cancelled or re-dated when you reschedule or cancel. Email invitations and calendar
            sync are not connected; the video room is hosted on the provider you chose.
          </p>
        </div>
      </div>

      {createOpen ? (
        <ConnectedEventFormModal
          mode="create"
          communityId={communityId}
          onClose={() => setCreateOpen(false)}
          onSaved={async () => {
            setCreateOpen(false);
            toast("Event created", "It now appears on the community calendar.");
            await load();
          }}
        />
      ) : null}

      {editing ? (
        <ConnectedEventFormModal
          key={editing.id}
          mode="edit"
          communityId={communityId}
          event={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            toast("Event updated", "Your changes are live.");
            await load();
          }}
        />
      ) : null}

      <Modal
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => (!open ? setCancelTarget(null) : undefined)}
        title={`Cancel “${cancelTarget?.title ?? "event"}”?`}
        description="Members will no longer see this event on the calendar."
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>
              Keep event
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800"
              onClick={() => {
                const target = cancelTarget;
                if (!target) return;
                setCancelTarget(null);
                void runAction(
                  target.id,
                  () =>
                    setLiveSessionStatus({
                      data: { sessionId: target.id, status: "cancelled" },
                    }),
                  "Event cancelled",
                  "It moved to your cancelled events.",
                );
              }}
            >
              <AlertTriangle className="h-4 w-4" /> Cancel event
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm leading-6 text-slate-700">
          <p>
            Cancelling keeps the event record and your notes, but removes it from the member
            calendar and event pages.
          </p>
          <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
            No attendee is emailed. You can move the event back to upcoming later.
          </div>
        </div>
      </Modal>
      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => (!open ? setDeleteTarget(null) : undefined)}
        title={`Delete “${deleteTarget?.title ?? "event"}”?`}
        description="This cannot be undone."
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Keep event
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800"
              onClick={() => {
                const target = deleteTarget;
                if (!target) return;
                setDeleteTarget(null);
                void runAction(
                  target.id,
                  () => deleteEvent({ data: { eventId: target.id } }),
                  "Event deleted",
                  "It is permanently removed.",
                );
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete event
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-6 text-slate-700">
          Deleting permanently removes the event and its RSVPs from your community.
        </p>
      </Modal>
    </CreatorShell>
  );
}

function ConnectedEventFormModal({
  mode,
  communityId,
  event,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  communityId: string;
  event?: ConnectedEvent;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [date, setDate] = useState(event ? toDateInput(event.startAt) : defaultDateInput());
  const [time, setTime] = useState(event ? toTimeInput(event.startAt) : "17:00");
  const [duration, setDuration] = useState(() => {
    if (!event?.endAt) return "60";
    const minutes = Math.round(
      (new Date(event.endAt).getTime() - new Date(event.startAt).getTime()) / 60000,
    );
    return String(Math.max(15, minutes));
  });
  const [capacity, setCapacity] = useState(event?.capacity ? String(event.capacity) : "");
  const [kind, setKind] = useState<ConnectedEvent["kind"]>(event?.kind ?? "live");
  const [venueMode, setVenueMode] = useState<"online" | "in-person">(
    event && event.location && !event.meetingUrl ? "in-person" : "online",
  );
  const [meetingUrl, setMeetingUrl] = useState(event?.meetingUrl ?? "");
  const [address, setAddress] = useState(
    event && event.location && !event.meetingUrl ? event.location : "",
  );
  const [recurrence, setRecurrence] = useState<RecurrenceKind>(
    parseRecurrence(event?.recurrence ?? undefined),
  );
  const [reminderEnabled, setReminderEnabled] = useState(Boolean(event?.reminderEnabled));
  const [provider, setProvider] = useState<ConnectedEvent["provider"]>(
    event?.provider ?? "external",
  );
  const [visibility, setVisibility] = useState<ConnectedEvent["visibility"]>(
    event?.visibility ?? "public",
  );
  const [membersOnly, setMembersOnly] = useState(event?.membersOnly ?? false);
  const [registrationRequired, setRegistrationRequired] = useState(
    event?.registrationRequired ?? false,
  );
  const [sessionStatus, setSessionStatus] = useState<"draft" | "scheduled">(
    event?.status === "draft" ? "draft" : "scheduled",
  );
  const [reminderOffsets] = useState<number[]>(
    event?.reminderOffsets?.length ? event.reminderOffsets : [1440, 60, 15],
  );
  const [timezone] = useState(resolvedTimezone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const next: Record<string, string> = {};
    const durationValue = Number(duration);
    const capacityValue = capacity.trim() === "" ? null : Number(capacity);

    if (title.trim().length < 2) next.title = "Use at least 2 characters.";
    if (description.trim().length > 5000)
      next.description = "Keep the description under 5,000 characters.";
    if (!date) next.date = "Choose a date.";
    if (!time) next.time = "Choose a start time.";
    if (!Number.isFinite(durationValue) || durationValue < 15)
      next.duration = "Use at least 15 minutes.";
    if (capacityValue !== null && (!Number.isInteger(capacityValue) || capacityValue < 1))
      next.capacity = "Capacity must be a whole number of at least 1.";
    if (venueMode === "online") {
      if (meetingUrl.trim() && !isValidMeetingUrl(meetingUrl)) {
        next.meetingUrl = "Use a full https:// meeting link.";
      }
    } else if (address.trim().length < 3) {
      next.address = "Add the venue address.";
    }
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length) return;

    const startDate = new Date(`${date}T${time}:00`);
    if (Number.isNaN(startDate.getTime())) {
      setErrors({ date: "Choose a valid date and time." });
      return;
    }
    const endDate = new Date(startDate.getTime() + durationValue * 60000);

    const validMeetingUrl =
      venueMode === "online" && isValidMeetingUrl(meetingUrl) ? meetingUrl.trim() : null;

    setSaving(true);
    try {
      const result =
        venueMode === "online"
          ? await saveLiveSession({
              data: {
                sessionId: mode === "create" ? null : event!.id,
                communityId,
                title: title.trim(),
                description: description.trim(),
                kind,
                provider,
                meetingUrl: validMeetingUrl,
                startAt: startDate.toISOString(),
                endAt: endDate.toISOString(),
                durationMinutes: durationValue,
                timezone,
                visibility,
                membersOnly,
                registrationRequired,
                capacity: capacityValue,
                // A session with no link yet is saved as a draft rather than pretending it is live.
                status: validMeetingUrl ? sessionStatus : "draft",
                reminderOffsets,
              },
            })
          : mode === "create"
            ? await createEvent({
                data: {
                  communityId,
                  title: title.trim(),
                  description: description.trim(),
                  startAt: startDate.toISOString(),
                  endAt: endDate.toISOString(),
                  timezone,
                  location: address.trim(),
                  meetingUrl: null,
                  kind,
                  capacity: capacityValue,
                  recurrence: recurrence === "none" ? null : recurrence,
                  reminderEnabled,
                },
              })
            : await updateEvent({
                data: {
                  communityId,
                  title: title.trim(),
                  description: description.trim(),
                  startAt: startDate.toISOString(),
                  endAt: endDate.toISOString(),
                  timezone,
                  location: address.trim(),
                  meetingUrl: null,
                  kind,
                  capacity: capacityValue,
                  recurrence: recurrence === "none" ? null : recurrence,
                  reminderEnabled,
                  eventId: event!.id,
                },
              });
      if (!result.ok) {
        setFormError(result.error.message);
        return;
      }
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => (!open ? onClose() : undefined)}
      title={mode === "create" ? "Create an event" : "Edit event"}
      description="Publishing adds this session to your community calendar and event pages."
      size="lg"
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="connected-event-form" disabled={saving}>
            {mode === "create" ? (
              <CalendarPlus className="h-4 w-4" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {saving ? "Saving…" : mode === "create" ? "Create event" : "Save changes"}
          </Button>
        </div>
      }
    >
      <form id="connected-event-form" onSubmit={submit} className="space-y-4" noValidate>
        {formError ? (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{formError}</p>
          </div>
        ) : null}
        <Field label="Event title" htmlFor="connected-event-title" error={errors.title} required>
          <Input
            id="connected-event-title"
            value={title}
            onChange={(inputEvent) => setTitle(inputEvent.target.value)}
            placeholder="e.g. Agent architecture teardown"
            invalid={Boolean(errors.title)}
          />
        </Field>
        <Field
          label="What will happen?"
          htmlFor="connected-event-description"
          hint="Be specific about the format and what members should bring."
          error={errors.description}
        >
          <Textarea
            id="connected-event-description"
            value={description}
            onChange={(inputEvent) => setDescription(inputEvent.target.value)}
            className="min-h-24"
            invalid={Boolean(errors.description)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" htmlFor="connected-event-date" error={errors.date} required>
            <Input
              id="connected-event-date"
              type="date"
              value={date}
              onChange={(inputEvent) => setDate(inputEvent.target.value)}
              invalid={Boolean(errors.date)}
            />
          </Field>
          <Field label="Start time" htmlFor="connected-event-time" error={errors.time} required>
            <Input
              id="connected-event-time"
              type="time"
              value={time}
              onChange={(inputEvent) => setTime(inputEvent.target.value)}
              invalid={Boolean(errors.time)}
            />
          </Field>
          <Field
            label="Duration (minutes)"
            htmlFor="connected-event-duration"
            error={errors.duration}
            required
          >
            <Input
              id="connected-event-duration"
              type="number"
              min={15}
              step={15}
              value={duration}
              onChange={(inputEvent) => setDuration(inputEvent.target.value)}
              invalid={Boolean(errors.duration)}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Event type" htmlFor="connected-event-kind">
            <Select
              id="connected-event-kind"
              value={kind}
              onChange={(inputEvent) => setKind(inputEvent.target.value as ConnectedEvent["kind"])}
            >
              <option value="live">Live session</option>
              <option value="workshop">Workshop</option>
              <option value="office-hours">Office hours</option>
              <option value="meetup">Meetup</option>
            </Select>
          </Field>
          <Field
            label="Capacity"
            htmlFor="connected-event-capacity"
            hint="Leave blank for unlimited."
            error={errors.capacity}
          >
            <Input
              id="connected-event-capacity"
              type="number"
              min={1}
              value={capacity}
              onChange={(inputEvent) => setCapacity(inputEvent.target.value)}
              invalid={Boolean(errors.capacity)}
            />
          </Field>
          <Field label="Repeats" htmlFor="connected-event-recurrence">
            <Select
              id="connected-event-recurrence"
              value={recurrence}
              onChange={(inputEvent) => setRecurrence(inputEvent.target.value as RecurrenceKind)}
            >
              {RECURRENCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="space-y-2">
          <span className="text-[13px] font-semibold text-slate-800">
            Where{" "}
            <span className="text-clay-600" aria-hidden="true">
              *
            </span>
          </span>
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1">
            <button
              type="button"
              aria-pressed={venueMode === "online"}
              onClick={() => setVenueMode("online")}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold",
                venueMode === "online" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
              )}
            >
              <Video className="h-3.5 w-3.5" /> Online
            </button>
            <button
              type="button"
              aria-pressed={venueMode === "in-person"}
              onClick={() => setVenueMode("in-person")}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold",
                venueMode === "in-person" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
              )}
            >
              <MapPin className="h-3.5 w-3.5" /> In person
            </button>
          </div>
        </div>
        {venueMode === "online" ? (
          <Field
            label="Meeting link"
            htmlFor="connected-event-meeting-url"
            hint="Optional. Members who can access the event see this link."
            error={errors.meetingUrl}
          >
            <Input
              id="connected-event-meeting-url"
              type="url"
              value={meetingUrl}
              onChange={(inputEvent) => setMeetingUrl(inputEvent.target.value)}
              placeholder="https://meet.example.com/room"
              invalid={Boolean(errors.meetingUrl)}
            />
          </Field>
        ) : (
          <Field label="Address" htmlFor="connected-event-address" error={errors.address} required>
            <Input
              id="connected-event-address"
              value={address}
              onChange={(inputEvent) => setAddress(inputEvent.target.value)}
              placeholder="Venue name and street address"
              invalid={Boolean(errors.address)}
            />
          </Field>
        )}
        {venueMode === "online" ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Hosting platform" htmlFor="connected-event-provider">
                <Select
                  id="connected-event-provider"
                  value={provider}
                  onChange={(inputEvent) =>
                    setProvider(inputEvent.target.value as ConnectedEvent["provider"])
                  }
                >
                  {SELECTABLE_EVENT_PROVIDERS.map((value) => (
                    <option key={value} value={value}>
                      {EVENT_PROVIDER_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Who can see it" htmlFor="connected-event-visibility">
                <Select
                  id="connected-event-visibility"
                  value={visibility}
                  onChange={(inputEvent) =>
                    setVisibility(inputEvent.target.value as ConnectedEvent["visibility"])
                  }
                >
                  <option value="public">Public on the community page</option>
                  <option value="members">Members of this community only</option>
                </Select>
              </Field>
              <Field
                label="Status"
                htmlFor="connected-event-status"
                hint={
                  isValidMeetingUrl(meetingUrl)
                    ? undefined
                    : "A session with no link saves as a draft."
                }
              >
                <Select
                  id="connected-event-status"
                  value={sessionStatus}
                  onChange={(inputEvent) =>
                    setSessionStatus(inputEvent.target.value as "draft" | "scheduled")
                  }
                >
                  <option value="draft">Save as draft</option>
                  <option value="scheduled">Publish (scheduled)</option>
                </Select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Checkbox
                id="connected-event-members-only"
                checked={membersOnly}
                onChange={setMembersOnly}
                label="Restrict attendance to members"
                description="Only active members receive the meeting link."
              />
              <Checkbox
                id="connected-event-registration"
                checked={registrationRequired}
                onChange={setRegistrationRequired}
                label="Ask members to register"
                description="Recorded against the session for planning."
              />
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <p className="font-semibold text-slate-800">Create the meeting where it lives</p>
              <p className="mt-1">
                When you host on Zoom, Google Meet, YouTube Live, Microsoft Teams or another
                provider, create the meeting there and paste its https:// link above. The Scenes
                does not create the room automatically, so the link is exactly the one you pasted.
              </p>
            </div>
          </div>
        ) : null}
        <div className="flex items-end pb-2">
          <Checkbox
            id="connected-event-reminder"
            checked={reminderEnabled}
            onChange={setReminderEnabled}
            label="Reminders in the notification centre"
            description="Sends in-app reminders 24 h, 1 h and 15 min before the session."
          />
        </div>
        <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          <p className="font-semibold text-slate-800">What is real here</p>
          <p className="mt-1">
            The session is saved to your community and appears on the member calendar with RSVPs.
            Members who can access it receive the meeting link, and in-app reminders are scheduled
            24 h, 1 h and 15 min before it starts. The Scenes does not host the video room itself.
          </p>
        </div>
      </form>
    </Modal>
  );
}
