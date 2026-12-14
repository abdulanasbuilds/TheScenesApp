import { AlertTriangle, Award, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * Every assessment surface renders through this notice. Scoring and certificates are computed
 * locally so the learning workflow can be tested; no attempt or certificate is stored on a server.
 */
export function AssessmentNotice({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950",
        className,
      )}
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="leading-6">
        <strong className="font-semibold">Sandbox assessment.</strong> Quiz scoring and certificates
        are simulated in this browser so the learning flow can be tested end to end. No attempt or
        certificate is saved to a server and no certificate is emailed.
      </p>
    </div>
  );
}

export function PassBadge({ passed, label }: { passed: boolean; label?: string }) {
  return (
    <Badge tone={passed ? "green" : "slate"}>
      {passed ? <Award className="h-3 w-3" /> : null}
      {label ?? (passed ? "Passed" : "Not passed yet")}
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
