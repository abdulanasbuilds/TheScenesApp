import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Download,
  LockKeyhole,
  Mail,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CoverArt, Field, Input, buttonClass } from "@/components/ui";
import { useToast } from "@/store/app-store";
import {
  formatMinor,
  findAffiliate,
  findCoupon,
  priceLabel,
  quoteOrder,
} from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { InlineError, SandboxNotice } from "@/features/commerce/ui";
import { ConnectedProductCheckout } from "@/features/commerce/connected";
import {
  getMarketplaceProductFn,
  getPaymentSettingsFn,
} from "@/features/commerce/commerce.functions";
import type { CommerceProduct, PaymentSettings } from "@/features/commerce/commerce-wire";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { formatDate } from "@/lib/utils";

type CheckoutSearch = { ref?: string };

const PAYMENT_SETTINGS_FALLBACK: PaymentSettings = {
  providers: [],
  anyReady: false,
  message: "Checkout is prepared but no payment processor is connected yet.",
};

export const Route = createFileRoute("/marketplace/$productId")({
  validateSearch: (search: Record<string, unknown>): CheckoutSearch =>
    typeof search.ref === "string" && search.ref ? { ref: search.ref } : {},
  loader: async ({ params }) => {
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return {
        connected: false as const,
        product: null as CommerceProduct | null,
        settings: PAYMENT_SETTINGS_FALLBACK,
      };
    }
    const [product, settings] = await Promise.all([
      getMarketplaceProductFn({ data: { slugOrId: params.productId } }),
      getPaymentSettingsFn({ data: {} }),
    ]);
    return {
      connected: true as const,
      product: product.ok ? product.data : null,
      settings: settings.ok ? settings.data : PAYMENT_SETTINGS_FALLBACK,
    };
  },
  head: () => ({ meta: [{ title: "Checkout — The Scenes" }] }),
  component: ProductRoute,
});

function ProductRoute() {
  const data = Route.useLoaderData();
  if (!data.connected) return <ProductPage />;
  if (!data.product) {
    return (
      <PublicShell active="/marketplace">
        <div className="mx-auto max-w-2xl px-4 py-20">
          <Card className="p-8 text-center">
            <ShoppingBag className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              This listing is not available
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              It may have been unpublished or the link may be wrong. The marketplace shows every
              listing that is currently on sale.
            </p>
            <Link to="/marketplace" className={buttonClass("primary", "md", "mt-6")}>
              Back to the marketplace
            </Link>
          </Card>
        </div>
      </PublicShell>
    );
  }
  return (
    <PublicShell active="/marketplace">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Marketplace
        </Link>
        <ConnectedProductCheckout product={data.product} settings={data.settings} />
      </div>
    </PublicShell>
  );
}

function ProductPage() {
  const { productId } = Route.useParams();
  const search = Route.useSearch();
  const { state, checkout, recordAbandonment } = useCommerce();
  const { toast } = useToast();

  const product = state.products.find(
    (item) =>
      (item.slug === productId || item.id === productId) &&
      (item.status === "published" || item.status === "archived"),
  );
  const plan = !product ? state.plans.find((item) => item.id === productId) : undefined;

  const [form, setForm] = useState({
    name: "",
    email: "",
    coupon: "",
    affiliate: search.ref ?? "",
  });
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{
    reference: string;
    totalMinor: number;
    discountMinor: number;
    deliveryUrl?: string;
    membershipUntil?: string;
  } | null>(null);

  const preview = useMemo(() => {
    if (!product && !plan) return null;
    return quoteOrder({
      product,
      plan,
      coupon: form.coupon ? findCoupon(state.coupons, form.coupon) : undefined,
      affiliate: form.affiliate ? findAffiliate(state.affiliates, form.affiliate) : undefined,
    });
  }, [product, plan, form.coupon, form.affiliate, state.coupons, state.affiliates]);

  if (!product && !plan) {
    return (
      <PublicShell active="/marketplace">
        <div className="mx-auto max-w-2xl px-4 py-20">
          <Card className="p-8 text-center">
            <ShoppingBag className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              This listing is not available
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              It may have been unpublished or the link may be wrong. The marketplace shows every
              listing that is currently on sale.
            </p>
            <Link to="/marketplace" className={buttonClass("primary", "md", "mt-6")}>
              Back to the marketplace
            </Link>
          </Card>
        </div>
      </PublicShell>
    );
  }

  const title = product?.title ?? plan?.name ?? "Purchase";
  const priceMinor = product?.priceMinor ?? plan?.priceMinor ?? 0;
  const description = product?.description ?? plan?.description ?? "";
  const includes = product?.includes ?? plan?.perks ?? [];
  const isPlan = Boolean(plan);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!preview || !preview.ok)
      return setError(preview?.ok === false ? preview.error : "Unavailable.");
    const result = checkout({
      ...(product ? { productId: product.id } : {}),
      ...(plan ? { planId: plan.id } : {}),
      customerName: form.name,
      customerEmail: form.email,
      ...(form.coupon ? { couponCode: form.coupon } : {}),
      ...(form.affiliate ? { affiliateCode: form.affiliate } : {}),
    });
    if (!result.ok) return setError(result.error);
    setError("");
    setReceipt({
      reference: result.order.reference,
      totalMinor: result.order.totalMinor,
      discountMinor: result.order.discountMinor,
      ...(product?.deliveryUrl ? { deliveryUrl: product.deliveryUrl } : {}),
      ...(isPlan
        ? {
            membershipUntil: new Date(
              Date.now() + (plan?.interval === "year" ? 365 : 30) * 86_400_000,
            ).toISOString(),
          }
        : {}),
    });
    toast(isPlan ? "Membership started" : "Purchase complete", "Recorded in the sandbox ledger.");
  };

  if (receipt) {
    return (
      <PublicShell active="/marketplace">
        <div className="mx-auto max-w-2xl px-4 py-16">
          <Card className="p-7 sm:p-9">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Check className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              {isPlan ? "You are a member" : "You are in"}
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {isPlan
                ? "The membership is active in this sandbox workspace and can be managed from the creator dashboard."
                : "The order is recorded and your access is ready."}
            </p>
            <dl className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Receipt</dt>
                <dd className="font-mono font-semibold text-slate-900">{receipt.reference}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Item</dt>
                <dd className="text-slate-900">{title}</dd>
              </div>
              {receipt.discountMinor ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Discount</dt>
                  <dd className="text-emerald-700">−{formatMinor(receipt.discountMinor)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Paid</dt>
                <dd className="font-semibold text-slate-900">{formatMinor(receipt.totalMinor)}</dd>
              </div>
              {receipt.membershipUntil ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Renews</dt>
                  <dd className="text-slate-900">{formatDate(receipt.membershipUntil)}</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              {receipt.deliveryUrl ? (
                <a
                  href={receipt.deliveryUrl}
                  className={buttonClass("primary", "md")}
                  rel="noreferrer noopener"
                  target="_blank"
                >
                  <Download className="h-4 w-4" /> Get your files
                </a>
              ) : null}
              {product ? (
                <Link
                  to="/library/$slug"
                  params={{ slug: product.slug }}
                  className={buttonClass("primary", "md")}
                >
                  Open in your library
                </Link>
              ) : null}
              <Link to="/marketplace" className={buttonClass("secondary", "md")}>
                Keep browsing
              </Link>
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500">
              Sandbox receipt. No card was charged and no email was sent.
            </p>
          </Card>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell active="/marketplace">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Marketplace
        </Link>

        <div className="mt-5 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <CoverArt
              seed={product?.slug ?? plan?.id ?? title}
              hue={((title.charCodeAt(0) || 200) * 7) % 360}
              label={isPlan ? "Membership" : (product?.kind ?? "Product")}
              className="h-56"
            />
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Badge tone="indigo">{isPlan ? "Membership" : (product?.kind ?? "Product")}</Badge>
              {product?.compareAtMinor ? <Badge tone="amber">Launch offer</Badge> : null}
              <Badge tone="outline">
                <BadgeCheck className="h-3 w-3" /> Sandbox listing
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-950">
              {title}
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600">{description}</p>

            {includes.length ? (
              <div className="mt-6">
                <h2 className="font-display text-base font-bold text-slate-950">What you get</h2>
                <ul className="mt-2 space-y-2 text-sm text-slate-700">
                  {includes.map((item) => (
                    <li key={item} className="flex gap-2">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                { icon: ShieldCheck, title: "Sandbox checkout", body: "No card, no charge." },
                {
                  icon: LockKeyhole,
                  title: "Validated pricing",
                  body: "Coupons and refunds obey real rules.",
                },
                { icon: Mail, title: "Receipt ready", body: "Delivery link appears on success." },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-3">
                    <Icon className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <Card className="p-5">
              <p className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
                {isPlan ? formatMinor(priceMinor) : priceLabel(priceMinor)}
                {isPlan ? (
                  <span className="text-sm font-medium text-slate-500"> /{plan?.interval}</span>
                ) : null}
              </p>
              {product?.compareAtMinor ? (
                <p className="text-sm text-slate-400 line-through">
                  {formatMinor(product.compareAtMinor)}
                </p>
              ) : null}

              <div className="mt-4">
                <SandboxNotice />
              </div>

              <form className="mt-4 space-y-3" onSubmit={submit} noValidate>
                <Field label="Your name" htmlFor="checkout-name" required>
                  <Input
                    id="checkout-name"
                    autoComplete="name"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </Field>
                <Field
                  label="Email"
                  htmlFor="checkout-email"
                  required
                  hint="Used for the receipt in a connected build."
                >
                  <Input
                    id="checkout-email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    onBlur={() => {
                      if (!form.email.trim()) return;
                      recordAbandonment({
                        customerName: form.name,
                        customerEmail: form.email,
                        itemTitle: title,
                        amountMinor: preview?.ok ? preview.quote.totalMinor : priceMinor,
                        ...(product ? { productId: product.id } : {}),
                        ...(plan ? { planId: plan.id } : {}),
                      });
                    }}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Coupon (optional)" htmlFor="checkout-coupon">
                    <Input
                      id="checkout-coupon"
                      value={form.coupon}
                      onChange={(event) =>
                        setForm({ ...form, coupon: event.target.value.toUpperCase() })
                      }
                      placeholder="LAUNCH20"
                    />
                  </Field>
                  <Field label="Referral code (optional)" htmlFor="checkout-affiliate">
                    <Input
                      id="checkout-affiliate"
                      value={form.affiliate}
                      onChange={(event) =>
                        setForm({ ...form, affiliate: event.target.value.toUpperCase() })
                      }
                      placeholder="AMA10"
                    />
                  </Field>
                </div>

                {preview && !preview.ok ? (
                  <InlineError>{preview.error}</InlineError>
                ) : preview && preview.ok ? (
                  <dl className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Subtotal</dt>
                      <dd className="text-slate-900">{formatMinor(preview.quote.subtotalMinor)}</dd>
                    </div>
                    {preview.quote.discountMinor ? (
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Coupon {preview.quote.couponCode}</dt>
                        <dd className="font-medium text-emerald-700">
                          −{formatMinor(preview.quote.discountMinor)}
                        </dd>
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5">
                      <dt className="font-semibold text-slate-900">Total</dt>
                      <dd className="font-bold text-slate-950">
                        {formatMinor(preview.quote.totalMinor)}
                      </dd>
                    </div>
                  </dl>
                ) : null}

                {error ? <InlineError>{error}</InlineError> : null}

                <button
                  type="submit"
                  className={buttonClass("primary", "lg", "w-full")}
                  disabled={preview ? !preview.ok : false}
                >
                  {isPlan ? "Join membership" : "Complete sandbox checkout"}
                </button>
              </form>
              <p className="mt-3 text-center text-xs leading-5 text-slate-500">
                This is a sandbox purchase. No payment method is requested.
              </p>
            </Card>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
