import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Cable,
  Check,
  Globe2,
  LayoutTemplate,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Webhook as WebhookIcon,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Stat,
  Textarea,
  Toggle,
} from "@/components/ui";
import { useToast } from "@/store/app-store";
import type { AutomationKind, WebhookEvent } from "./contracts";
import { formatMinor } from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading, SandboxNotice } from "./ui";

const eventLabels: Record<WebhookEvent, string> = {
  "order.paid": "Order paid",
  "order.refunded": "Order refunded",
  "subscription.created": "Subscription created",
  "subscription.cancelled": "Subscription cancelled",
  "withdrawal.paid": "Withdrawal paid",
};

const automationChannelLabel: Record<AutomationKind, string> = {
  "abandoned-checkout": "Abandoned checkout",
  welcome: "Welcome",
  receipt: "Receipt",
  "win-back": "Win-back",
};

export function GrowthPanel() {
  const {
    state,
    updateSettings,
    createLandingPage,
    toggleLandingPage,
    deleteLandingPage,
    toggleAutomation,
    sendRecovery,
    createWebhook,
    toggleWebhook,
    testWebhook,
  } = useCommerce();
  const { toast } = useToast();

  const [settings, setSettings] = useState({
    storeName: state.settings.storeName,
    supportEmail: state.settings.supportEmail,
    fromEmail: state.settings.fromEmail,
    whatsappNumber: state.settings.whatsappNumber,
    customDomain: state.settings.customDomain,
  });
  const [domain, setDomain] = useState(state.settings.customDomain);
  const [domainError, setDomainError] = useState("");
  const [settingsError, setSettingsError] = useState("");

  const [pageDraft, setPageDraft] = useState({
    title: "",
    headline: "",
    subheadline: "",
    productId: state.products[0]?.id ?? "",
  });
  const [pageError, setPageError] = useState("");

  const [hookDraft, setHookDraft] = useState({ url: "", events: ["order.paid"] as WebhookEvent[] });
  const [hookError, setHookError] = useState("");

  const saveSettings = (event: FormEvent) => {
    event.preventDefault();
    if (settings.fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.fromEmail))
      return setSettingsError("Enter a valid from-address.");
    if (settings.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.supportEmail))
      return setSettingsError("Enter a valid support address.");
    updateSettings(settings);
    setSettingsError("");
    toast("Business settings saved", "Used by receipts, recovery messages and the storefront.");
  };

  const verifyDomain = (event: FormEvent) => {
    event.preventDefault();
    const value = domain.trim().toLowerCase();
    if (!value) return setDomainError("Enter the domain you own.");
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(value))
      return setDomainError("Enter a domain like studio.example.com — no protocol or spaces.");
    updateSettings({
      customDomain: value,
      domainStatus: state.settings.domainStatus === "unconfigured" ? "pending" : "verified",
    });
    setSettings((current) => ({ ...current, customDomain: value }));
    setDomainError("");
    toast(
      "Domain saved",
      state.settings.domainStatus === "unconfigured"
        ? "Marked pending. Verify it when DNS is connected."
        : "Marked verified in this sandbox workspace.",
    );
  };

  const submitPage = (event: FormEvent) => {
    event.preventDefault();
    if (!pageDraft.title.trim()) return setPageError("Give the landing page a name.");
    if (!pageDraft.headline.trim()) return setPageError("Write the headline.");
    createLandingPage({
      title: pageDraft.title,
      headline: pageDraft.headline,
      subheadline: pageDraft.subheadline,
      productIds: [pageDraft.productId || state.products[0]?.id].filter(Boolean) as string[],
    });
    setPageDraft({
      title: "",
      headline: "",
      subheadline: "",
      productId: state.products[0]?.id ?? "",
    });
    setPageError("");
    toast("Landing page created", "Publish it to share the link.");
  };

  const submitHook = (event: FormEvent) => {
    event.preventDefault();
    if (!/^https?:\/\/.+\..+/.test(hookDraft.url.trim()))
      return setHookError("Enter a full https:// endpoint.");
    if (hookDraft.events.length === 0) return setHookError("Choose at least one event.");
    createWebhook(hookDraft.url, hookDraft.events);
    setHookDraft({ url: "", events: ["order.paid"] });
    setHookError("");
    toast("Webhook added", "Send a test event to confirm the endpoint in your own tooling.");
  };

  const pendingAbandoned = state.abandonedCheckouts.filter((entry) => !entry.recovered).length;
  const abandonedAutomation = state.automations.find(
    (automation) => automation.kind === "abandoned-checkout",
  );

  return (
    <div className="space-y-6">
      <SandboxNotice />
      <PanelHeading
        title="Growth and business infrastructure"
        description="Landing pages, your own domain, notification channels, abandoned-checkout recovery and webhooks — wired to the same orders and customers."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Landing pages"
          value={`${state.landingPages.filter((page) => page.published).length}/${state.landingPages.length}`}
          hint="Published / total"
        />
        <Stat
          label="Abandoned checkouts"
          value={String(pendingAbandoned)}
          hint="Not yet recovered"
        />
        <Stat
          label="Recovered revenue"
          value={formatMinor(abandonedAutomation?.recoveredRevenueMinor ?? 0)}
          hint={`${abandonedAutomation?.recovered ?? 0} recovered`}
        />
        <Stat label="Webhooks" value={String(state.webhooks.length)} hint="Active endpoints" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Mail className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Business identity and
            channels
          </h3>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveSettings} noValidate>
            <Field label="Store name" htmlFor="settings-store">
              <Input
                id="settings-store"
                value={settings.storeName}
                onChange={(event) => setSettings({ ...settings, storeName: event.target.value })}
              />
            </Field>
            <Field label="Support email" htmlFor="settings-support">
              <Input
                id="settings-support"
                type="email"
                value={settings.supportEmail}
                onChange={(event) => setSettings({ ...settings, supportEmail: event.target.value })}
                placeholder="hello@example.com"
              />
            </Field>
            <Field
              label="Receipt from-address"
              htmlFor="settings-from"
              hint="Email notifications use this sender when connected."
            >
              <Input
                id="settings-from"
                type="email"
                value={settings.fromEmail}
                onChange={(event) => setSettings({ ...settings, fromEmail: event.target.value })}
                placeholder="receipts@example.com"
              />
            </Field>
            <Field
              label="WhatsApp number"
              htmlFor="settings-whatsapp"
              hint="Used by WhatsApp automations when connected."
            >
              <Input
                id="settings-whatsapp"
                value={settings.whatsappNumber}
                onChange={(event) =>
                  setSettings({ ...settings, whatsappNumber: event.target.value })
                }
                placeholder="+233 24 000 0000"
              />
            </Field>
            {settingsError ? (
              <div className="sm:col-span-2">
                <InlineError>{settingsError}</InlineError>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">
                Save settings
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Globe2 className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Custom domain
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Point a domain you own at your storefront. DNS is not changed from this sandbox:
            verification is simulated so the configuration flow can be tested.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge
              tone={
                state.settings.domainStatus === "verified"
                  ? "green"
                  : state.settings.domainStatus === "pending"
                    ? "amber"
                    : "slate"
              }
            >
              {state.settings.domainStatus === "verified"
                ? "Verified"
                : state.settings.domainStatus === "pending"
                  ? "Pending DNS"
                  : "Not configured"}
            </Badge>
            {state.settings.customDomain ? (
              <code className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                {state.settings.customDomain}
              </code>
            ) : null}
          </div>
          <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={verifyDomain} noValidate>
            <Field label="Domain" htmlFor="settings-domain" className="min-w-52 flex-1">
              <Input
                id="settings-domain"
                value={domain}
                onChange={(event) => setDomain(event.target.value)}
                placeholder="studio.example.com"
              />
            </Field>
            <Button type="submit" variant="secondary" size="sm">
              <RefreshCw className="h-3.5 w-3.5" />
              {state.settings.domainStatus === "unconfigured" ? "Save domain" : "Verify"}
            </Button>
          </form>
          {domainError ? <InlineError>{domainError}</InlineError> : null}
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
          <LayoutTemplate className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Landing pages
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          A focused page for one offer. Each page carries its own visits and conversions so you can
          see what it earns.
        </p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submitPage} noValidate>
          <Field label="Page name" htmlFor="landing-title" required>
            <Input
              id="landing-title"
              value={pageDraft.title}
              onChange={(event) => setPageDraft({ ...pageDraft, title: event.target.value })}
              placeholder="e.g. Content systems"
            />
          </Field>
          <Field label="Promoted product" htmlFor="landing-product">
            <Select
              id="landing-product"
              value={pageDraft.productId}
              onChange={(event) => setPageDraft({ ...pageDraft, productId: event.target.value })}
            >
              <option value="">No product</option>
              {state.products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Headline" htmlFor="landing-headline" required className="sm:col-span-2">
            <Input
              id="landing-headline"
              value={pageDraft.headline}
              onChange={(event) => setPageDraft({ ...pageDraft, headline: event.target.value })}
              placeholder="The promise a visitor reads first."
            />
          </Field>
          <Field label="Subheadline" htmlFor="landing-subheadline" className="sm:col-span-2">
            <Textarea
              id="landing-subheadline"
              value={pageDraft.subheadline}
              onChange={(event) => setPageDraft({ ...pageDraft, subheadline: event.target.value })}
              placeholder="Supporting detail and who it is for."
            />
          </Field>
          {pageError ? (
            <div className="sm:col-span-2">
              <InlineError>{pageError}</InlineError>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit" size="sm">
              <Plus className="h-4 w-4" /> Create landing page
            </Button>
          </div>
        </form>

        <div className="mt-4">
          {state.landingPages.length === 0 ? (
            <EmptyState
              icon={<LayoutTemplate className="h-5 w-5" />}
              title="No landing pages yet"
              description="Create one above. Publish it to get a public link you can share."
              compact
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {state.landingPages.map((page) => (
                <li key={page.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{page.title}</p>
                      <Badge tone={page.published ? "green" : "slate"}>
                        {page.published ? "Published" : "Draft"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{page.headline}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {page.visits} visits · {page.conversions} conversions ·{" "}
                      {page.visits
                        ? `${((page.conversions / page.visits) * 100).toFixed(1)}%`
                        : "no rate yet"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {page.published ? (
                      <a
                        href={`/l/${page.slug}`}
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                      >
                        Open <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        toggleLandingPage(page.id);
                        toast(
                          page.published ? "Landing page unpublished" : "Landing page published",
                        );
                      }}
                    >
                      {page.published ? "Unpublish" : "Publish"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        deleteLandingPage(page.id);
                        toast("Landing page deleted");
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Send className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Automations
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Emails and WhatsApp messages triggered by real purchase behaviour.
          </p>
          <ul className="mt-3 divide-y divide-slate-100">
            {state.automations.map((automation) => (
              <li key={automation.id} className="py-2">
                <Toggle
                  id={`automation-${automation.id}`}
                  checked={automation.enabled}
                  onChange={() => {
                    toggleAutomation(automation.id);
                    toast(automation.enabled ? "Automation paused" : "Automation enabled");
                  }}
                  label={`${automation.name}`}
                  description={`${automationChannelLabel[automation.kind]} · ${
                    automation.channel === "whatsapp"
                      ? "WhatsApp"
                      : automation.channel === "in-app"
                        ? "In-app"
                        : "Email"
                  } · delay ${automation.delayMinutes}m · sent ${automation.sent}${
                    automation.kind === "abandoned-checkout"
                      ? ` · recovered ${automation.recovered} (${formatMinor(
                          automation.recoveredRevenueMinor,
                        )})`
                      : ""
                  }`}
                />
                {automation.kind === "abandoned-checkout" ? (
                  <div className="flex flex-wrap items-center gap-2 pb-2">
                    <Badge tone={pendingAbandoned ? "amber" : "slate"}>
                      {pendingAbandoned} waiting
                    </Badge>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!automation.enabled || pendingAbandoned === 0}
                      onClick={() => {
                        sendRecovery(automation.id);
                        toast(
                          "Recovery queued",
                          `${pendingAbandoned} message${pendingAbandoned === 1 ? "" : "s"} added to the sandbox outbox.`,
                        );
                      }}
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Send recovery now
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Nothing leaves this device. Messages are counted in the sandbox so the automation logic
            can be reviewed before a provider is connected.
          </p>
        </Card>

        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <WebhookIcon className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Webhooks
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Send signed order events to your own tools. Test events are simulated locally.
          </p>
          <form className="mt-3 space-y-3" onSubmit={submitHook} noValidate>
            <Field label="Endpoint URL" htmlFor="webhook-url">
              <Input
                id="webhook-url"
                value={hookDraft.url}
                onChange={(event) => setHookDraft({ ...hookDraft, url: event.target.value })}
                placeholder="https://hooks.example.com/the-scenes"
              />
            </Field>
            <fieldset>
              <legend className="text-[13px] font-semibold text-slate-800">Events</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.keys(eventLabels) as WebhookEvent[]).map((event) => {
                  const active = hookDraft.events.includes(event);
                  return (
                    <button
                      key={event}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setHookDraft({
                          ...hookDraft,
                          events: active
                            ? hookDraft.events.filter((item) => item !== event)
                            : [...hookDraft.events, event],
                        })
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {eventLabels[event]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {hookError ? <InlineError>{hookError}</InlineError> : null}
            <Button type="submit" size="sm">
              <Plus className="h-4 w-4" /> Add webhook
            </Button>
          </form>

          {state.webhooks.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No endpoints configured.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {state.webhooks.map((webhook) => (
                <li key={webhook.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="max-w-full truncate text-xs text-slate-700">
                      {webhook.url}
                    </code>
                    <Badge
                      tone={
                        webhook.lastStatus === "delivered"
                          ? "green"
                          : webhook.lastStatus === "failed"
                            ? "amber"
                            : "slate"
                      }
                    >
                      {webhook.lastStatus === "delivered"
                        ? "Delivered"
                        : webhook.lastStatus === "failed"
                          ? "Failed"
                          : "Never sent"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {webhook.events.map((event) => eventLabels[event]).join(", ")} ·{" "}
                    {webhook.deliveries} test deliveries
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        testWebhook(webhook.id);
                        toast("Test event recorded", "Endpoint marked delivered in the sandbox.");
                      }}
                    >
                      <Cable className="h-3.5 w-3.5" /> Send test
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => toggleWebhook(webhook.id)}>
                      {webhook.active ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
          <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Connection status
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Payments",
              detail: "Sandbox ledger",
              ready: true,
            },
            {
              label: "Email",
              detail: settings.fromEmail ? settings.fromEmail : "Not configured",
              ready: Boolean(settings.fromEmail),
            },
            {
              label: "WhatsApp",
              detail: settings.whatsappNumber ? settings.whatsappNumber : "Not configured",
              ready: Boolean(settings.whatsappNumber),
            },
            {
              label: "Webhooks",
              detail: `${state.webhooks.filter((webhook) => webhook.active).length} active`,
              ready: state.webhooks.some((webhook) => webhook.active),
            },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                <Badge tone={item.ready ? "green" : "slate"}>{item.ready ? "Ready" : "Off"}</Badge>
              </div>
              <p className="mt-1 truncate text-xs text-slate-500">{item.detail}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Provider credentials are never stored in this workspace. Connecting a live payment or
          messaging provider is a separate, approved deployment step.
        </p>
      </Card>
    </div>
  );
}
