import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  CreditCard,
  Library,
  Loader2,
  LockKeyhole,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CoverArt,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  buttonClass,
} from "@/components/ui";
import { relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import { formatMinor, parseMoneyToMinor, priceLabel } from "./domain";
import {
  beginCheckoutFn,
  deleteCommerceProductFn,
  getPaymentSettingsFn,
  listCreatorOrdersFn,
  listCreatorPayoutsFn,
  listCreatorProductsFn,
  listMyEntitlementsFn,
  refundCommerceOrderFn,
  requestCommercePayoutFn,
  saveCommerceProductFn,
  setCommerceProductStatusFn,
  verifyCheckoutFn,
} from "./commerce.functions";
import type {
  CommerceEntitlement,
  CommerceOrder,
  CommercePayout,
  CommerceProduct,
  PaymentProviderId,
  PaymentSettings,
} from "./commerce-wire";

/* ---------------------------------------------------------------------------------------------- */
/* Payment status banner                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export function PaymentStatusNotice({ settings }: Readonly<{ settings: PaymentSettings }>) {
  if (settings.anyReady) {
    const ready = settings.providers.filter((provider) => provider.state === "ready");
    return (
      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Live checkout is on.{" "}
          {ready.map((provider) => provider.label.split(" (")[0]).join(" and ")} can accept card and
          Mobile Money payments, and access is granted the moment the processor confirms the charge.
        </p>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <CreditCard className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{settings.message}</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Marketplace                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

export function ConnectedMarketplace({
  products,
  settings,
}: Readonly<{ products: readonly CommerceProduct[]; settings: PaymentSettings }>) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return products;
    return products.filter((product) =>
      `${product.title} ${product.description} ${product.kind}`.toLowerCase().includes(normalized),
    );
  }, [products, query]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <PaymentStatusNotice settings={settings} />

      {filtered.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title={query ? "No products match that search" : "Nothing is listed yet"}
            description={
              query
                ? "Try a different word, or clear the search to see everything on sale."
                : "Creators have not published a product yet. A listing appears the moment a creator publishes it — nothing is fabricated here."
            }
            compact
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => (
            <Card key={product.id} as="article" className="flex flex-col overflow-hidden">
              <CoverArt
                seed={product.slug}
                hue={(product.title.charCodeAt(0) * 7) % 360}
                label={product.kind}
                rounded="rounded-none"
                className="h-36"
              />
              <div className="flex flex-1 flex-col p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="outline">{product.kind}</Badge>
                  {product.priceMinor <= 0 ? <Badge tone="green">Free</Badge> : null}
                  {product.compareAtMinor ? <Badge tone="amber">On offer</Badge> : null}
                </div>
                <h3 className="mt-2 font-display text-base font-bold text-slate-950">
                  {product.title}
                </h3>
                <p className="mt-1 line-clamp-2 flex-1 text-sm text-slate-600">
                  {product.description}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-base font-extrabold text-slate-950">
                    {priceLabel(product.priceMinor, product.currency)}
                    {product.compareAtMinor ? (
                      <span className="ml-2 text-xs font-normal text-slate-400 line-through">
                        {formatMinor(product.compareAtMinor, product.currency)}
                      </span>
                    ) : null}
                  </p>
                  <Link
                    to="/marketplace/$productId"
                    params={{ productId: product.slug }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-indigo-700 px-3.5 text-[13px] font-semibold text-white hover:bg-indigo-800"
                  >
                    View <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Product checkout                                                                               */
/* ---------------------------------------------------------------------------------------------- */

export function ConnectedProductCheckout({
  product,
  settings,
}: Readonly<{ product: CommerceProduct; settings: PaymentSettings }>) {
  const { toast } = useToast();
  const readyProviders = settings.providers.filter((provider) => provider.state === "ready");
  const [provider, setProvider] = useState<PaymentProviderId | "">(
    readyProviders[0]?.id ?? settings.providers[0]?.id ?? "",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    if (!settings.anyReady) {
      setError(settings.message);
      return;
    }
    if (!provider) {
      setError("Choose a payment method.");
      return;
    }
    setSubmitting(true);
    const result = await beginCheckoutFn({
      data: { productId: product.id, provider, customerName: name, customerEmail: email },
    });
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error.message);
      return;
    }
    if (result.data.authorizationUrl) {
      toast("Redirecting to payment", "Complete the payment in the processor's secure page.");
      window.location.assign(result.data.authorizationUrl);
      return;
    }
    setSubmitting(false);
    setError("The processor did not return a checkout link. Please try again.");
  };

  return (
    <div className="mt-5 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
      <div>
        <CoverArt
          seed={product.slug}
          hue={((product.title.charCodeAt(0) || 200) * 7) % 360}
          label={product.kind}
          className="h-56"
        />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Badge tone="indigo">{product.kind}</Badge>
          {product.compareAtMinor ? <Badge tone="amber">Launch offer</Badge> : null}
          <Badge tone="outline">
            <BadgeCheck className="h-3 w-3" /> Verified listing
          </Badge>
        </div>
        <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-950">
          {product.title}
        </h1>
        <p className="mt-3 text-base leading-7 text-slate-600">{product.description}</p>
        {product.includes.length ? (
          <div className="mt-6">
            <h2 className="font-display text-base font-bold text-slate-950">What you get</h2>
            <ul className="mt-2 space-y-2 text-sm text-slate-700">
              {product.includes.map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div>
        <Card className="p-5">
          <p className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
            {priceLabel(product.priceMinor, product.currency)}
          </p>
          {product.compareAtMinor ? (
            <p className="text-sm text-slate-400 line-through">
              {formatMinor(product.compareAtMinor, product.currency)}
            </p>
          ) : null}

          <div className="mt-4">
            <PaymentStatusNotice settings={settings} />
          </div>

          <form className="mt-4 space-y-3" onSubmit={submit} noValidate>
            <Field label="Your name" htmlFor="connected-checkout-name" required>
              <Input
                id="connected-checkout-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={!settings.anyReady}
              />
            </Field>
            <Field
              label="Email"
              htmlFor="connected-checkout-email"
              required
              hint="The receipt and access link are tied to this address."
            >
              <Input
                id="connected-checkout-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={!settings.anyReady}
              />
            </Field>
            <Field label="Pay with" htmlFor="connected-checkout-provider" required>
              <Select
                id="connected-checkout-provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value as PaymentProviderId)}
                disabled={!settings.anyReady}
              >
                {settings.providers.map((option) => (
                  <option key={option.id} value={option.id} disabled={option.state !== "ready"}>
                    {option.label}
                    {option.state !== "ready" ? " — not connected" : ""}
                  </option>
                ))}
              </Select>
            </Field>

            {error ? (
              <p role="alert" className="text-sm font-medium text-red-600">
                {error}
              </p>
            ) : null}

            <Button type="submit" className="w-full" disabled={!settings.anyReady || submitting}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              Pay {priceLabel(product.priceMinor, product.currency)}
            </Button>
          </form>
          <p className="mt-3 text-center text-xs leading-5 text-slate-500">
            Payments are processed by the connected provider. The Scenes never stores your card
            details.
          </p>
        </Card>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Checkout completion                                                                            */
/* ---------------------------------------------------------------------------------------------- */

type VerifyState =
  | { state: "loading" }
  | { state: "paid"; productSlug: string | null }
  | { state: "pending"; productSlug: string | null }
  | { state: "failed"; productSlug: string | null }
  | { state: "error"; message: string };

export function ConnectedCheckoutComplete({ reference }: Readonly<{ reference: string }>) {
  const [result, setResult] = useState<VerifyState>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await verifyCheckoutFn({ data: { reference } });
      if (cancelled) return;
      if (!response.ok) {
        setResult({ state: "error", message: response.error.message });
        return;
      }
      setResult({
        state: response.data.status === "unknown" ? "pending" : response.data.status,
        productSlug: response.data.productSlug,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [reference]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <Card className="p-7 sm:p-9">
        {result.state === "loading" ? (
          <div className="flex items-center gap-3 text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin" />
            <p className="text-sm">Confirming your payment with the processor…</p>
          </div>
        ) : result.state === "paid" ? (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Check className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              Payment confirmed
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Your payment was verified and your access is ready in your library.
            </p>
            <dl className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Receipt</dt>
                <dd className="font-mono font-semibold text-slate-900">{reference}</dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/library" className={buttonClass("primary", "md")}>
                <Package className="h-4 w-4" /> Open your library
              </Link>
              <Link to="/marketplace" className={buttonClass("secondary", "md")}>
                Keep browsing
              </Link>
            </div>
          </>
        ) : result.state === "pending" ? (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <Receipt className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              Payment not confirmed yet
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              The processor has not confirmed this payment. If you completed it, refresh in a moment
              or check your email for the receipt. Access is granted automatically the moment the
              processor confirms.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => window.location.reload()}>
                Check again
              </Button>
              <Link to="/marketplace" className={buttonClass("secondary", "md")}>
                Back to marketplace
              </Link>
            </div>
          </>
        ) : result.state === "failed" ? (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <X className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              Payment did not succeed
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This payment was not completed, so no access was granted and nothing was charged to
              you.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/marketplace" className={buttonClass("primary", "md")}>
                Try again
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              We could not confirm this order
            </h1>
            <p role="alert" className="mt-2 text-sm leading-6 text-slate-600">
              {result.message}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/marketplace" className={buttonClass("secondary", "md")}>
                Back to marketplace
              </Link>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Creator commerce workspace                                                                     */
/* ---------------------------------------------------------------------------------------------- */

const KIND_OPTIONS = [
  "download",
  "course",
  "lesson",
  "bundle",
  "template",
  "live",
  "community",
] as const;
const CURRENCY_OPTIONS = ["GHS", "USD", "NGN", "KES", "ZAR"] as const;

type ProductDraft = {
  productId: string | null;
  title: string;
  kind: string;
  price: string;
  compareAt: string;
  currency: string;
  status: "draft" | "published" | "archived";
  description: string;
  deliveryUrl: string;
  deliveryKey: string;
  includes: string;
};

const EMPTY_DRAFT: ProductDraft = {
  productId: null,
  title: "",
  kind: "download",
  price: "",
  compareAt: "",
  currency: "GHS",
  status: "draft",
  description: "",
  deliveryUrl: "",
  deliveryKey: "",
  includes: "",
};

function draftFromProduct(product: CommerceProduct): ProductDraft {
  return {
    productId: product.id,
    title: product.title,
    kind: product.kind,
    price: String(product.priceMinor / 100),
    compareAt: product.compareAtMinor ? String(product.compareAtMinor / 100) : "",
    currency: product.currency,
    status: product.status,
    description: product.description,
    deliveryUrl: product.deliveryUrl ?? "",
    deliveryKey: product.deliveryKey ?? "",
    includes: product.includes.join("\n"),
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function ConnectedCreatorCommerce({
  initialProducts,
  initialOrders,
  initialPayouts,
  initialAvailableMinor,
  settings,
}: Readonly<{
  initialProducts: readonly CommerceProduct[];
  initialOrders: readonly CommerceOrder[];
  initialPayouts: readonly CommercePayout[];
  initialAvailableMinor: number;
  settings: PaymentSettings;
}>) {
  const { toast } = useToast();
  const [tab, setTab] = useState("products");
  const [products, setProducts] = useState<CommerceProduct[]>([...initialProducts]);
  const [orders, setOrders] = useState<CommerceOrder[]>([...initialOrders]);
  const [payouts, setPayouts] = useState<CommercePayout[]>([...initialPayouts]);
  const [availableMinor, setAvailableMinor] = useState(initialAvailableMinor);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    const [productResult, orderResult, payoutResult] = await Promise.all([
      listCreatorProductsFn({ data: {} }),
      listCreatorOrdersFn({ data: {} }),
      listCreatorPayoutsFn({ data: {} }),
    ]);
    if (productResult.ok) setProducts(productResult.data.products);
    if (orderResult.ok) {
      setOrders(orderResult.data.orders);
      setAvailableMinor(orderResult.data.availableMinor);
    }
    if (payoutResult.ok) {
      setPayouts(payoutResult.data.payouts);
      setAvailableMinor(payoutResult.data.availableMinor);
    }
    setRefreshing(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PaymentStatusNotice settings={settings} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mt-6 mb-6">
          <TabsTrigger value="products">Products ({products.length})</TabsTrigger>
          <TabsTrigger value="orders">Orders ({orders.length})</TabsTrigger>
          <TabsTrigger value="payouts">Payouts</TabsTrigger>
        </TabsList>

        <TabsContent value="products">
          <ProductsTab
            products={products}
            refreshing={refreshing}
            onChanged={(next) => setProducts(next)}
            onRefresh={refresh}
          />
        </TabsContent>

        <TabsContent value="orders">
          <OrdersTab orders={orders} onRefresh={refresh} toast={toast} />
        </TabsContent>

        <TabsContent value="payouts">
          <PayoutsTab
            payouts={payouts}
            availableMinor={availableMinor}
            settings={settings}
            onRefresh={refresh}
            toast={toast}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ProductsTab({
  products,
  onChanged,
  onRefresh,
  refreshing,
}: Readonly<{
  products: readonly CommerceProduct[];
  onChanged: (next: CommerceProduct[]) => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
}>) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const startNew = () => {
    setDraft(EMPTY_DRAFT);
    setError("");
    setOpen(true);
  };
  const startEdit = (product: CommerceProduct) => {
    setDraft(draftFromProduct(product));
    setError("");
    setOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const priceMinor = parseMoneyToMinor(draft.price);
    if (priceMinor === null || priceMinor < 0) {
      setError("Enter a valid price, for example 49.99 or 0 for free.");
      return;
    }
    const compareMinor = draft.compareAt.trim() ? parseMoneyToMinor(draft.compareAt) : null;
    if (compareMinor !== null && (compareMinor <= priceMinor || compareMinor < 0)) {
      setError("The original price must be higher than the sale price.");
      return;
    }
    const includes = draft.includes
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const slug = slugify(draft.title);
    if (slug.length < 2) {
      setError("Give the product a title of at least two characters.");
      return;
    }
    setSaving(true);
    const result = await saveCommerceProductFn({
      data: {
        productId: draft.productId,
        title: draft.title,
        slug,
        description: draft.description,
        kind: draft.kind as CommerceProduct["kind"],
        priceMinor,
        compareAtMinor: compareMinor,
        currency: draft.currency as CommerceProduct["currency"],
        status: draft.status,
        deliveryUrl: draft.deliveryUrl.trim() || null,
        deliveryKey: draft.deliveryKey.trim() || null,
        includes,
      },
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    onChanged([...result.data.products]);
    setOpen(false);
    toast("Product saved", draft.productId ? "Your changes are live." : "It is ready to publish.");
  };

  const changeStatus = async (product: CommerceProduct, status: CommerceProduct["status"]) => {
    const result = await setCommerceProductStatusFn({ data: { productId: product.id, status } });
    if (!result.ok) {
      toast("Could not update", result.error.message);
      return;
    }
    onChanged([...result.data.products]);
  };

  const remove = async (product: CommerceProduct) => {
    const result = await deleteCommerceProductFn({ data: { productId: product.id } });
    if (!result.ok) {
      toast("Could not delete", result.error.message);
      return;
    }
    onChanged([...result.data.products]);
    toast("Product deleted", `${product.title} is no longer listed.`);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Publish a product and it appears on the marketplace and in every entitled buyer's library.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void onRefresh()}
            disabled={refreshing}
          >
            {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Refresh
          </Button>
          <Button size="sm" onClick={startNew}>
            <Plus className="h-3.5 w-3.5" /> New product
          </Button>
        </div>
      </div>

      {products.length === 0 ? (
        <Card className="mt-4 p-6">
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title="No products yet"
            description="Create your first product to start selling. Nothing is charged until a buyer pays through a connected processor."
            action={
              <Button onClick={startNew}>
                <Plus className="h-4 w-4" /> New product
              </Button>
            }
            compact
          />
        </Card>
      ) : (
        <ul className="mt-4 space-y-3">
          {products.map((product) => (
            <li key={product.id}>
              <Card className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="outline">{product.kind}</Badge>
                    <Badge
                      tone={
                        product.status === "published"
                          ? "green"
                          : product.status === "draft"
                            ? "amber"
                            : "outline"
                      }
                    >
                      {product.status}
                    </Badge>
                    <span className="text-xs text-slate-500">/{product.slug}</span>
                  </div>
                  <p className="mt-1 truncate font-semibold text-slate-900">{product.title}</p>
                  <p className="text-sm text-slate-500">
                    {priceLabel(product.priceMinor, product.currency)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {product.status === "published" ? (
                    <>
                      <a
                        href={`/marketplace/${product.slug}`}
                        className={buttonClass("secondary", "sm")}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View listing
                      </a>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void changeStatus(product, "draft")}
                      >
                        Unpublish
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onClick={() => void changeStatus(product, "published")}>
                      Publish
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => startEdit(product)}>
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void remove(product)}
                    aria-label={`Delete ${product.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={open}
        onOpenChange={setOpen}
        title={draft.productId ? "Edit product" : "New product"}
        description="Everything here is stored for real. Publishing makes it available on the marketplace."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {draft.status === "published" ? "Save & publish" : "Save draft"}
            </Button>
          </div>
        }
      >
        <form id="product-form" className="space-y-4" onSubmit={save} noValidate>
          <Field label="Title" htmlFor="product-title" required>
            <Input
              id="product-title"
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="product-kind" required>
              <Select
                id="product-kind"
                value={draft.kind}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value })}
              >
                {KIND_OPTIONS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Currency" htmlFor="product-currency" required>
              <Select
                id="product-currency"
                value={draft.currency}
                onChange={(event) => setDraft({ ...draft, currency: event.target.value })}
              >
                {CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price" htmlFor="product-price" required hint="Use 0 for a free product.">
              <Input
                id="product-price"
                inputMode="decimal"
                value={draft.price}
                onChange={(event) => setDraft({ ...draft, price: event.target.value })}
                placeholder="49.99"
              />
            </Field>
            <Field label="Original price (optional)" htmlFor="product-compare">
              <Input
                id="product-compare"
                inputMode="decimal"
                value={draft.compareAt}
                onChange={(event) => setDraft({ ...draft, compareAt: event.target.value })}
                placeholder="79.99"
              />
            </Field>
          </div>
          <Field label="Status" htmlFor="product-status" required>
            <Select
              id="product-status"
              value={draft.status}
              onChange={(event) =>
                setDraft({ ...draft, status: event.target.value as ProductDraft["status"] })
              }
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </Select>
          </Field>
          <Field label="Description" htmlFor="product-description">
            <Textarea
              id="product-description"
              rows={4}
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </Field>
          <Field
            label="Delivery link (optional)"
            htmlFor="product-delivery-url"
            hint="Shown to the buyer after a confirmed payment. Must be https."
          >
            <Input
              id="product-delivery-url"
              value={draft.deliveryUrl}
              onChange={(event) => setDraft({ ...draft, deliveryUrl: event.target.value })}
              placeholder="https://…"
            />
          </Field>
          <Field
            label="Access code (optional)"
            htmlFor="product-delivery-key"
            hint="Any note the buyer needs, kept with the entitlement."
          >
            <Input
              id="product-delivery-key"
              value={draft.deliveryKey}
              onChange={(event) => setDraft({ ...draft, deliveryKey: event.target.value })}
            />
          </Field>
          <Field label="What's included" htmlFor="product-includes" hint="One item per line.">
            <Textarea
              id="product-includes"
              rows={3}
              value={draft.includes}
              onChange={(event) => setDraft({ ...draft, includes: event.target.value })}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}

function OrdersTab({
  orders,
  onRefresh,
  toast,
}: Readonly<{
  orders: readonly CommerceOrder[];
  onRefresh: () => Promise<void>;
  toast: (title: string, description?: string) => void;
}>) {
  const [refundTarget, setRefundTarget] = useState<CommerceOrder | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const startRefund = (order: CommerceOrder) => {
    setRefundTarget(order);
    setAmount(String((order.amountMinor - order.refundedMinor) / 100));
    setReason("");
    setError("");
  };

  const submitRefund = async (event: FormEvent) => {
    event.preventDefault();
    if (!refundTarget) return;
    const amountMinor = parseMoneyToMinor(amount);
    if (amountMinor === null || amountMinor <= 0) {
      setError("Enter a refund amount greater than zero.");
      return;
    }
    setBusy(true);
    const result = await refundCommerceOrderFn({
      data: { orderId: refundTarget.id, amountMinor, reason: reason.trim() || "Creator refund" },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setRefundTarget(null);
    toast("Refund recorded", "The processor confirmed the refund.");
    void onRefresh();
  };

  if (orders.length === 0) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<Receipt className="h-5 w-5" />}
          title="No orders yet"
          description="Orders appear here the moment a buyer completes a real payment."
          compact
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {orders.map((order) => (
        <Card key={order.id} className="flex flex-wrap items-center gap-4 p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={
                  order.status === "paid"
                    ? "green"
                    : order.status === "pending"
                      ? "amber"
                      : "outline"
                }
              >
                {order.status}
              </Badge>
              <span className="font-mono text-xs text-slate-500">{order.reference}</span>
              <span className="text-xs text-slate-400">
                {relativeTime(order.createdAt)} · {order.provider}
              </span>
            </div>
            <p className="mt-1 truncate font-semibold text-slate-900">{order.productTitle}</p>
            <p className="text-sm text-slate-500">
              {order.customerName} · {order.customerEmail}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display font-extrabold text-slate-950">
              {formatMinor(order.amountMinor, order.currency)}
            </p>
            <p className="text-xs text-slate-500">
              net {formatMinor(order.netMinor, order.currency)}
              {order.refundedMinor > 0
                ? ` · refunded ${formatMinor(order.refundedMinor, order.currency)}`
                : ""}
            </p>
          </div>
          {order.status === "paid" ? (
            <Button variant="secondary" size="sm" onClick={() => startRefund(order)}>
              Refund
            </Button>
          ) : null}
        </Card>
      ))}

      <Modal
        open={Boolean(refundTarget)}
        onOpenChange={(open) => {
          if (!open) setRefundTarget(null);
        }}
        title="Refund order"
        description="The processor refunds the buyer first; the ledger is updated only after it confirms."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="refund-form" disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Banknote className="h-4 w-4" />
              )}
              Issue refund
            </Button>
          </div>
        }
      >
        <form id="refund-form" className="space-y-4" onSubmit={submitRefund} noValidate>
          {refundTarget ? (
            <p className="text-sm text-slate-600">
              {refundTarget.productTitle} —{" "}
              {formatMinor(refundTarget.amountMinor, refundTarget.currency)} paid
            </p>
          ) : null}
          <Field label="Refund amount" htmlFor="refund-amount" required>
            <Input
              id="refund-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor="refund-reason">
            <Input
              id="refund-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Customer support"
            />
          </Field>
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}

function PayoutsTab({
  payouts,
  availableMinor,
  settings,
  onRefresh,
  toast,
}: Readonly<{
  payouts: readonly CommercePayout[];
  availableMinor: number;
  settings: PaymentSettings;
  onRefresh: () => Promise<void>;
  toast: (title: string, description?: string) => void;
}>) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [provider, setProvider] = useState<PaymentProviderId>(
    settings.providers.find((entry) => entry.state === "ready")?.id ?? "paystack",
  );
  const [destinationType, setDestinationType] = useState<"bank" | "mobile_money">("bank");
  const [label, setLabel] = useState("");
  const [account, setAccount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const amountMinor = parseMoneyToMinor(amount);
    if (amountMinor === null || amountMinor <= 0) {
      setError("Enter a withdrawal amount greater than zero.");
      return;
    }
    if (amountMinor > availableMinor) {
      setError(
        `That is more than your available balance of ${formatMinor(availableMinor, "GHS")}.`,
      );
      return;
    }
    if (destinationType === "bank" && !bankCode.trim()) {
      setError("Enter the bank code for a bank withdrawal.");
      return;
    }
    setBusy(true);
    const result = await requestCommercePayoutFn({
      data: {
        amountMinor,
        currency: "GHS",
        provider,
        destinationType,
        destinationLabel: label,
        destinationAccount: account,
        destinationBankCode: destinationType === "bank" ? bankCode : "",
      },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setOpen(false);
    toast(
      "Payout submitted",
      "Your processor is sending it to the destination. The status updates here as it settles.",
    );
    void onRefresh();
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Available to withdraw
            </p>
            <p className="font-display text-2xl font-extrabold text-slate-950">
              {formatMinor(availableMinor, "GHS")}
            </p>
          </div>
        </div>
        <Button
          onClick={() => {
            setOpen(true);
            setError("");
          }}
          disabled={!settings.anyReady || availableMinor <= 0}
        >
          <Banknote className="h-4 w-4" /> Request payout
        </Button>
      </Card>

      {!settings.anyReady ? (
        <p className="text-sm text-slate-500">
          Connect a payment processor before requesting a payout; withdrawals are paid through it.
        </p>
      ) : null}

      {payouts.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Banknote className="h-5 w-5" />}
            title="No payouts yet"
            description="Your settled balance becomes withdrawable here once an order is paid."
            compact
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          {payouts.map((payout) => (
            <li key={payout.id}>
              <Card className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        payout.status === "paid"
                          ? "green"
                          : payout.status === "failed" || payout.status === "cancelled"
                            ? "outline"
                            : "amber"
                      }
                    >
                      {payout.status}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      {payout.provider} · {payout.destinationType.replace("_", " ")}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-700">{payout.destinationLabel}</p>
                  <p className="text-xs text-slate-400">{relativeTime(payout.createdAt)}</p>
                </div>
                <p className="font-display font-extrabold text-slate-950">
                  {formatMinor(payout.amountMinor, payout.currency)}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Request a payout"
        description="Withdrawals are paid through your connected processor to a bank account or Mobile Money number."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="payout-form" disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Banknote className="h-4 w-4" />
              )}
              Request payout
            </Button>
          </div>
        }
      >
        <form id="payout-form" className="space-y-4" onSubmit={submit} noValidate>
          <Field label="Amount" htmlFor="payout-amount" required>
            <Input
              id="payout-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Processor" htmlFor="payout-provider" required>
              <Select
                id="payout-provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value as PaymentProviderId)}
              >
                {settings.providers.map((entry) => (
                  <option key={entry.id} value={entry.id} disabled={entry.state !== "ready"}>
                    {entry.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Destination" htmlFor="payout-destination-type" required>
              <Select
                id="payout-destination-type"
                value={destinationType}
                onChange={(event) =>
                  setDestinationType(event.target.value as "bank" | "mobile_money")
                }
              >
                <option value="bank">Bank account</option>
                <option value="mobile_money">Mobile Money</option>
              </Select>
            </Field>
          </div>
          <Field label="Account holder / wallet name" htmlFor="payout-label" required>
            <Input
              id="payout-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Field label="Account number / MSISDN" htmlFor="payout-account" required>
            <Input
              id="payout-account"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
            />
          </Field>
          {destinationType === "bank" ? (
            <Field label="Bank code" htmlFor="payout-bank-code" required>
              <Input
                id="payout-bank-code"
                value={bankCode}
                onChange={(event) => setBankCode(event.target.value)}
                placeholder="e.g. 058"
              />
            </Field>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Buyer library (entitlements)                                                                    */
/* ---------------------------------------------------------------------------------------------- */

export function ConnectedLibrary({
  initialEntitlements,
}: Readonly<{ initialEntitlements: readonly CommerceEntitlement[] }>) {
  const [entitlements, setEntitlements] = useState<CommerceEntitlement[]>([...initialEntitlements]);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    const result = await listMyEntitlementsFn({ data: {} });
    if (result.ok) setEntitlements([...result.data]);
    setRefreshing(false);
  };

  const active = entitlements.filter((item) => item.status === "active");
  const revoked = entitlements.filter((item) => item.status === "revoked");

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Items owned" value={active.length} hint="Active access" />
          <Stat label="Refunded" value={revoked.length} hint="Access ended" />
        </div>
        <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Refresh
        </Button>
      </div>

      {entitlements.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<Library className="h-5 w-5" />}
          title="Nothing in your library yet"
          description="Buy a product on the marketplace and it appears here the moment your payment is confirmed."
          action={
            <Link to="/marketplace" className={buttonClass("primary", "md")}>
              Browse the marketplace
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 space-y-3">
          {entitlements.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                  {item.status === "revoked" ? (
                    <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Library className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                    {item.productTitle}
                    {item.status === "revoked" ? <Badge tone="clay">Refunded</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.status === "revoked" ? "Access ended" : "Purchased"}{" "}
                    {relativeTime(item.createdAt)}
                  </p>
                </div>
                {item.status === "active" ? (
                  item.deliveryUrl ? (
                    <a
                      href={item.deliveryUrl}
                      className={buttonClass("primary", "sm")}
                      rel="noreferrer noopener"
                      target="_blank"
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <Link
                      to="/library/$slug"
                      params={{ slug: item.productSlug }}
                      className={buttonClass("primary", "sm")}
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )
                ) : (
                  <Link
                    to="/marketplace/$productId"
                    params={{ productId: item.productSlug }}
                    className={buttonClass("secondary", "sm")}
                  >
                    Buy again
                  </Link>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Expose settings through a helper so the marketplace route loader can reuse it. */
export async function loadPaymentSettings(): Promise<PaymentSettings> {
  const result = await getPaymentSettingsFn({ data: {} });
  return result.ok
    ? result.data
    : { providers: [], anyReady: false, message: "Payment settings are unavailable." };
}
