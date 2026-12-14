import { AlertTriangle, Flag, FlaskConical, MessageSquareText } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Badge, Button, Field, Select, Textarea } from "@/components/ui";
import type { ReportReason } from "./contracts";
import { cn } from "@/lib/utils";

/**
 * Every course-discussion surface renders through this notice. Posts are stored in this browser
 * only, so a learner is never misled into thinking a real person can read or reply to them.
 */
export function DiscussionNotice({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950",
        className,
      )}
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="leading-6">
        <strong className="font-semibold">Sandbox discussion.</strong> Posts and replies are stored
        in this browser only so the course-discussion flow can be tested. Nothing is sent to another
        person or a server.
      </p>
    </div>
  );
}

export function CourseBadge({ title }: { title: string }) {
  return (
    <Badge tone="indigo">
      <MessageSquareText className="h-3 w-3" />
      {title}
    </Badge>
  );
}

export function PanelHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-950">
          {title}
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

export const reportReasonLabels: Record<ReportReason, string> = {
  spam: "Spam or advertising",
  harassment: "Harassment or hate",
  off_topic: "Off topic",
  other: "Something else",
};

/**
 * Learner report control for a post or a single reply. It is honest that reporting is a local
 * moderation action: the note goes into the creator review queue in this browser, nowhere else.
 */
export function ReportControl({
  id,
  label,
  onReport,
}: {
  id: string;
  label: string;
  onReport: (reason: ReportReason, note: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("spam");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <p role="status" className="text-xs font-semibold text-emerald-700">
        Reported for review.
      </p>
    );
  }

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={label}>
        <Flag className="h-3.5 w-3.5" /> Report
      </Button>
    );
  }

  return (
    <form
      className="w-full space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!onReport(reason, note)) {
          setError("You have already reported this.");
          return;
        }
        setError("");
        setSent(true);
      }}
    >
      <Field label="Reason" htmlFor={`${id}-reason`}>
        <Select
          id={`${id}-reason`}
          value={reason}
          onChange={(event) => setReason(event.target.value as ReportReason)}
        >
          {(Object.keys(reportReasonLabels) as ReportReason[]).map((key) => (
            <option key={key} value={key}>
              {reportReasonLabels[key]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="What is wrong? (optional)" htmlFor={`${id}-note`}>
        <Textarea
          id={`${id}-note`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Add a short note for the moderator."
        />
      </Field>
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Send report
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
