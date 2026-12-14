import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, UserCheck, UserX, X } from "lucide-react";
import { Avatar, Badge, Button, Card } from "@/components/ui";
import {
  decideMembershipRequest,
  listMembershipRequests,
} from "@/features/community/community.functions";
import type { MembershipRequest } from "@/features/community/community-wire";
import { useToast } from "@/store/app-store";

type Status = "loading" | "ready" | "error";

/**
 * Membership requests for a community the caller manages. Every decision goes through the
 * caller-bound `creator_decide_membership_request` command; nothing is approved in the browser only.
 */
export function MembershipRequestsPanel({ communityId }: { communityId: string }) {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    setError("");
    const result = await listMembershipRequests({ data: { communityId } });
    if (!result.ok) {
      setStatus("error");
      setError(result.error.message);
      return;
    }
    setRequests([...result.data]);
    setStatus("ready");
  }, [communityId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const decide = async (request: MembershipRequest, approve: boolean) => {
    setBusyId(request.id);
    try {
      const result = await decideMembershipRequest({
        data: { membershipId: request.id, approve },
      });
      if (!result.ok) {
        toast("Could not save the decision", result.error.message);
        return;
      }
      toast(
        approve ? "Request approved" : "Request declined",
        approve
          ? `${request.displayName} is now a member.`
          : `${request.displayName} was notified.`,
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Membership requests
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            People waiting to join. Approving makes them an active member; declining notifies them.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void load()}
          disabled={status === "loading"}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {status === "loading" ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading requests…
        </p>
      ) : status === "error" ? (
        <p role="alert" className="mt-5 text-sm font-semibold text-rose-700">
          {error}
        </p>
      ) : requests.length ? (
        <ul className="mt-5 space-y-3">
          {requests.map((request) => (
            <li key={request.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    name={request.displayName}
                    src={request.avatarUrl ?? undefined}
                    size={40}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{request.displayName}</p>
                    <p className="text-xs text-slate-500">@{request.handle}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => void decide(request, true)}
                    disabled={busyId === request.id}
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void decide(request, false)}
                    disabled={busyId === request.id}
                  >
                    <X className="h-3.5 w-3.5" /> Decline
                  </Button>
                </div>
              </div>
              {request.message ? (
                <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  {request.message}
                </p>
              ) : null}
              {request.answers.length ? (
                <dl className="mt-3 space-y-2">
                  {request.answers.map((answer) => (
                    <div key={answer.questionId} className="text-sm">
                      <dt className="font-semibold text-slate-700">{answer.prompt}</dt>
                      <dd className="text-slate-600">{answer.answer}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          <UserCheck className="h-5 w-5 text-slate-400" aria-hidden="true" />
          No pending requests. New requests appear here and in your notifications.
        </div>
      )}

      {status === "ready" && requests.length ? (
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-500">
          <UserX className="h-3.5 w-3.5" aria-hidden="true" />A declined person is notified and may
          request again later.
        </p>
      ) : null}
    </Card>
  );
}
