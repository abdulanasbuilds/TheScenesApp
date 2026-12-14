import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  CreditCard,
  Database,
  Globe,
  Mail,
  MessageCircle,
  PlugZap,
  ShieldCheck,
} from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import { Badge, Card, EmptyState, Stat } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import {
  COMING_SOON_CHANNELS,
  type IntegrationCard,
  type IntegrationState,
} from "@/features/integrations/contracts";
import { getIntegrationsViewFn } from "@/features/integrations/integrations.functions";

export const Route = createFileRoute("/dashboard/integrations")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/integrations");
    const result = await getIntegrationsViewFn({ data: {} });
    return {
      ok: result.ok,
      view: result.ok ? result.data : null,
      error: result.ok ? null : result.error.message,
    };
  },
  head: () => ({ meta: [{ title: "Integrations — The Scenes creator workspace" }] }),
  component: IntegrationsPage,
});

const stateLabels: Record<IntegrationState, string> = {
  ready: "Ready",
  "configured-unverified": "Configured — needs a live test",
  disabled: "Not configured",
  missing: "Missing configuration",
  misconfigured: "Needs attention",
  unhealthy: "Unhealthy",
};

function stateTone(state: IntegrationState): "green" | "indigo" | "slate" | "amber" | "clay" {
  if (state === "ready") return "green";
  if (state === "configured-unverified") return "indigo";
  if (state === "disabled") return "slate";
  if (state === "misconfigured" || state === "unhealthy") return "clay";
  return "amber";
}

const STATE_ICONS: Record<IntegrationState, typeof CheckCircle2> = {
  ready: CheckCircle2,
  "configured-unverified": ShieldCheck,
  disabled: Clock3,
  missing: AlertTriangle,
  misconfigured: AlertTriangle,
  unhealthy: AlertTriangle,
};

function findIntegration(view: { integrations: readonly IntegrationCard[] }, name: string) {
  return view.integrations.find((integration) => integration.name === name);
}

function IntegrationsPage() {
  const { view, error } = Route.useLoaderData();

  return (
    <CreatorShell active="integrations">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Connections
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Integrations
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            What is connected for this workspace right now, and the creator-owned channels that are
            still coming. Payment keys are added by the platform operator, never inside this page.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        {!view ? (
          <Card className="p-6">
            <EmptyState
              type="error"
              icon={<PlugZap className="h-5 w-5" />}
              title="Integration status is unavailable"
              description={error ?? "Try again in a moment."}
            />
          </Card>
        ) : (
          <div className="space-y-8">
            <PaymentPanel view={view} />
            <ConnectedPanel view={view} />
            <ComingSoonPanel />
          </div>
        )}
      </div>
    </CreatorShell>
  );
}

function PaymentPanel({ view }: { view: { integrations: readonly IntegrationCard[] } }) {
  const paystack = findIntegration(view, "payment-paystack");
  const flutterwave = findIntegration(view, "payment-flutterwave");
  return (
    <section aria-labelledby="payments-heading">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2
            id="payments-heading"
            className="font-display text-lg font-extrabold tracking-tight text-slate-950"
          >
            Payments and payouts
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Checkout, webhook fulfilment and creator payouts run through one provider adapter. A
            provider only becomes available when its keys are present.
          </p>
        </div>
        <CreditCard className="hidden h-6 w-6 text-slate-400 sm:block" aria-hidden="true" />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[paystack, flutterwave].map((integration) =>
          integration ? (
            <IntegrationStatusCard key={integration.name} integration={integration} />
          ) : null,
        )}
      </div>
    </section>
  );
}

function ConnectedPanel({ view }: { view: { integrations: readonly IntegrationCard[] } }) {
  const storage = findIntegration(view, "object-storage");
  const notifications = findIntegration(view, "notifications");
  const accountEmail = findIntegration(view, "account-email");
  const items = [storage, notifications, accountEmail].filter((item): item is IntegrationCard =>
    Boolean(item),
  );
  const readyCount = items.filter((item) => item.state === "ready").length;
  return (
    <section aria-labelledby="connected-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="connected-heading"
            className="font-display text-lg font-extrabold tracking-tight text-slate-950"
          >
            Platform services
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Storage, notifications and account email that the platform runs for every community.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Ready now" value={readyCount} hint="Fully connected" />
          <Stat label="Services" value={items.length} hint="Tracked here" />
        </div>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((integration) => (
          <IntegrationStatusCard key={integration.name} integration={integration} />
        ))}
      </div>
    </section>
  );
}

function IntegrationStatusCard({ integration }: { integration: IntegrationCard }) {
  const Icon = STATE_ICONS[integration.state];
  const tone = stateTone(integration.state);
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm font-bold text-slate-900">{integration.label}</p>
        </div>
        <Badge tone={tone}>{stateLabels[integration.state]}</Badge>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{integration.detail}</p>
      {integration.missingVariables.length ? (
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
          <p className="font-semibold">Operator adds:</p>
          <p className="mt-0.5 font-mono text-[11px] break-all">
            {integration.missingVariables.join(", ")}
          </p>
        </div>
      ) : null}
    </Card>
  );
}

const comingSoonIcons = {
  whatsapp: MessageCircle,
  email: Mail,
  "custom-domain": Globe,
} as const;

function ComingSoonPanel() {
  return (
    <section aria-labelledby="coming-soon-heading">
      <div className="flex items-center gap-2">
        <Clock3 className="h-5 w-5 text-slate-400" aria-hidden="true" />
        <div>
          <h2
            id="coming-soon-heading"
            className="font-display text-lg font-extrabold tracking-tight text-slate-950"
          >
            Creator-owned channels
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            These run on the creator's own accounts, so they are marked coming soon instead of being
            faked with a platform-managed connection.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {COMING_SOON_CHANNELS.map((channel) => {
          const Icon = comingSoonIcons[channel.id];
          return (
            <Card key={channel.id} className="flex h-full flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <Badge tone="amber">Coming Soon</Badge>
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">{channel.label}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">{channel.summary}</p>
              <p className="mt-auto pt-3 text-xs leading-5 text-slate-500">{channel.ownerNote}</p>
            </Card>
          );
        })}
      </div>
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
        <Database className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Nothing here mints a fake provider success. When a channel is connected it will appear in
          the lists above with its real state, and a delivery is only reported after the provider
          confirms it.
        </p>
      </div>
    </section>
  );
}
