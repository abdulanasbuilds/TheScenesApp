import { useState, type FormEvent } from "react";
import { BadgePercent, Copy, Handshake, PauseCircle, PlayCircle, Plus, Ticket } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Stat } from "@/components/ui";
import { useToast } from "@/store/app-store";
import type { CouponDiscount } from "./contracts";
import { formatMinor, parseMoneyToMinor } from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading } from "./ui";

export function MarketingPanel() {
  const { state, createCoupon, toggleCoupon, createAffiliate, toggleAffiliate } = useCommerce();
  const { toast } = useToast();

  const [couponDraft, setCouponDraft] = useState({
    code: "",
    label: "",
    type: "percent" as "percent" | "fixed",
    value: "20",
    min: "",
    max: "100",
    productId: "all",
  });
  const [couponError, setCouponError] = useState("");

  const [affiliateDraft, setAffiliateDraft] = useState({
    name: "",
    email: "",
    code: "",
    commission: "20",
  });
  const [affiliateError, setAffiliateError] = useState("");

  const publishedProduct = state.products.find((product) => product.status === "published");

  const submitCoupon = (event: FormEvent) => {
    event.preventDefault();
    if (!couponDraft.code.trim()) return setCouponError("Enter a coupon code.");
    const value = Number(couponDraft.value);
    if (!Number.isFinite(value) || value <= 0) return setCouponError("Enter a discount value.");
    if (couponDraft.type === "percent" && value > 100)
      return setCouponError("A percentage discount cannot exceed 100%.");
    const discount: CouponDiscount =
      couponDraft.type === "percent"
        ? { type: "percent", percent: Math.round(value) }
        : { type: "fixed", amountMinor: Math.round(value * 100) };
    const created = createCoupon({
      code: couponDraft.code,
      label: couponDraft.label || couponDraft.code,
      discount,
      productIds: couponDraft.productId === "all" ? [] : [couponDraft.productId],
      minSubtotalMinor: parseMoneyToMinor(couponDraft.min) ?? 0,
      maxRedemptions: Number(couponDraft.max) || 1,
    });
    if (!created) return setCouponError("Enter a coupon code.");
    setCouponDraft({
      code: "",
      label: "",
      type: "percent",
      value: "20",
      min: "",
      max: "100",
      productId: "all",
    });
    setCouponError("");
    toast(`Coupon ${created.code} created`, "Buyers can use it at checkout straight away.");
  };

  const submitAffiliate = (event: FormEvent) => {
    event.preventDefault();
    if (!affiliateDraft.name.trim()) return setAffiliateError("Enter the partner's name.");
    if (!affiliateDraft.code.trim()) return setAffiliateError("Enter a referral code.");
    const commission = Number(affiliateDraft.commission);
    if (!Number.isFinite(commission) || commission < 0 || commission > 90)
      return setAffiliateError("Commission must be between 0 and 90%.");
    const created = createAffiliate({
      name: affiliateDraft.name,
      email: affiliateDraft.email,
      code: affiliateDraft.code,
      commissionPercent: commission,
    });
    if (!created) return setAffiliateError("Enter a referral code.");
    setAffiliateDraft({ name: "", email: "", code: "", commission: "20" });
    setAffiliateError("");
    toast(`Affiliate ${created.code} created`, "Their code now works at checkout.");
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast("Copied", value);
    } catch {
      toast("Copy the link manually", value);
    }
  };

  return (
    <div className="space-y-6">
      <PanelHeading
        title="Coupons and affiliates"
        description="Promotions that change the amount a buyer pays, and partners who earn a share of the net. Both are validated at checkout, not just displayed."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Active coupons"
          value={String(state.coupons.filter((c) => c.status === "active").length)}
        />
        <Stat
          label="Redemptions"
          value={String(state.coupons.reduce((sum, c) => sum + c.redemptions, 0))}
        />
        <Stat
          label="Affiliate conversions"
          value={String(state.affiliates.reduce((sum, a) => sum + a.conversions, 0))}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Ticket className="h-4 w-4 text-indigo-700" aria-hidden="true" /> New coupon
          </h3>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submitCoupon} noValidate>
            <Field label="Code" htmlFor="coupon-code" required>
              <Input
                id="coupon-code"
                value={couponDraft.code}
                onChange={(event) =>
                  setCouponDraft({ ...couponDraft, code: event.target.value.toUpperCase() })
                }
                placeholder="LAUNCH20"
              />
            </Field>
            <Field label="Label" htmlFor="coupon-label">
              <Input
                id="coupon-label"
                value={couponDraft.label}
                onChange={(event) => setCouponDraft({ ...couponDraft, label: event.target.value })}
                placeholder="Launch offer"
              />
            </Field>
            <Field label="Discount type" htmlFor="coupon-type">
              <Select
                id="coupon-type"
                value={couponDraft.type}
                onChange={(event) =>
                  setCouponDraft({
                    ...couponDraft,
                    type: event.target.value as "percent" | "fixed",
                  })
                }
              >
                <option value="percent">Percentage</option>
                <option value="fixed">Fixed amount (GH₵)</option>
              </Select>
            </Field>
            <Field
              label={couponDraft.type === "percent" ? "Percent off" : "Amount off (GH₵)"}
              htmlFor="coupon-value"
              required
            >
              <Input
                id="coupon-value"
                inputMode="decimal"
                value={couponDraft.value}
                onChange={(event) => setCouponDraft({ ...couponDraft, value: event.target.value })}
              />
            </Field>
            <Field label="Minimum spend (GH₵)" htmlFor="coupon-min" hint="Blank means none.">
              <Input
                id="coupon-min"
                inputMode="decimal"
                value={couponDraft.min}
                onChange={(event) => setCouponDraft({ ...couponDraft, min: event.target.value })}
              />
            </Field>
            <Field label="Redemption limit" htmlFor="coupon-max">
              <Input
                id="coupon-max"
                inputMode="numeric"
                value={couponDraft.max}
                onChange={(event) => setCouponDraft({ ...couponDraft, max: event.target.value })}
              />
            </Field>
            <Field label="Applies to" htmlFor="coupon-product" className="sm:col-span-2">
              <Select
                id="coupon-product"
                value={couponDraft.productId}
                onChange={(event) =>
                  setCouponDraft({ ...couponDraft, productId: event.target.value })
                }
              >
                <option value="all">The whole catalogue</option>
                {state.products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.title}
                  </option>
                ))}
              </Select>
            </Field>
            {couponError ? (
              <div className="sm:col-span-2">
                <InlineError>{couponError}</InlineError>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">
                <Plus className="h-4 w-4" /> Create coupon
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Handshake className="h-4 w-4 text-indigo-700" aria-hidden="true" /> New affiliate
          </h3>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submitAffiliate} noValidate>
            <Field label="Partner name" htmlFor="affiliate-name" required>
              <Input
                id="affiliate-name"
                value={affiliateDraft.name}
                onChange={(event) =>
                  setAffiliateDraft({ ...affiliateDraft, name: event.target.value })
                }
                placeholder="e.g. Ama Mensah"
              />
            </Field>
            <Field label="Partner email" htmlFor="affiliate-email">
              <Input
                id="affiliate-email"
                type="email"
                value={affiliateDraft.email}
                onChange={(event) =>
                  setAffiliateDraft({ ...affiliateDraft, email: event.target.value })
                }
                placeholder="partner@example.com"
              />
            </Field>
            <Field label="Referral code" htmlFor="affiliate-code" required>
              <Input
                id="affiliate-code"
                value={affiliateDraft.code}
                onChange={(event) =>
                  setAffiliateDraft({
                    ...affiliateDraft,
                    code: event.target.value.toUpperCase(),
                  })
                }
                placeholder="AMA10"
              />
            </Field>
            <Field label="Commission (%)" htmlFor="affiliate-commission">
              <Input
                id="affiliate-commission"
                inputMode="numeric"
                value={affiliateDraft.commission}
                onChange={(event) =>
                  setAffiliateDraft({ ...affiliateDraft, commission: event.target.value })
                }
              />
            </Field>
            {affiliateError ? (
              <div className="sm:col-span-2">
                <InlineError>{affiliateError}</InlineError>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">
                <Plus className="h-4 w-4" /> Create affiliate
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <BadgePercent className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Coupons
          </h3>
        </div>
        {state.coupons.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Ticket className="h-5 w-5" />}
              title="No coupons yet"
              description="Create a percentage or fixed-amount coupon above, then try it on a checkout in the marketplace."
              compact
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Discount</th>
                  <th className="px-4 py-2.5">Used</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.coupons.map((coupon) => (
                  <tr key={coupon.id}>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-slate-900">{coupon.code}</p>
                      <p className="text-xs text-slate-500">{coupon.label}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {coupon.discount.type === "percent"
                        ? `${coupon.discount.percent}% off`
                        : `${formatMinor(coupon.discount.amountMinor)} off`}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {coupon.redemptions} / {coupon.maxRedemptions}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={coupon.status === "active" ? "green" : "slate"}>
                        {coupon.status === "active" ? "Active" : "Paused"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleCoupon(coupon.id)}>
                        {coupon.status === "active" ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5" /> Pause
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5" /> Resume
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Handshake className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Affiliates
          </h3>
        </div>
        {state.affiliates.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Handshake className="h-5 w-5" />}
              title="No affiliates yet"
              description="Add a partner and share their referral link. Commission is deducted from the creator's net when the coupon or code is used."
              compact
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {state.affiliates.map((affiliate) => {
              const link = publishedProduct
                ? `/marketplace/${publishedProduct.slug}?ref=${affiliate.code}`
                : `/marketplace?ref=${affiliate.code}`;
              return (
                <div
                  key={affiliate.id}
                  className="flex flex-wrap items-start justify-between gap-3 p-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-950">{affiliate.name}</p>
                      <Badge tone={affiliate.status === "active" ? "green" : "slate"}>
                        {affiliate.status === "active" ? "Active" : "Paused"}
                      </Badge>
                      <Badge tone="outline">{affiliate.commissionPercent}% commission</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{affiliate.email || "No email"}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <code className="rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-700">
                        {link}
                      </code>
                      <Button variant="ghost" size="sm" onClick={() => void copy(link)}>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Clicks / sales</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {affiliate.clicks} / {affiliate.conversions}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleAffiliate(affiliate.id)}
                    >
                      {affiliate.status === "active" ? "Pause" : "Resume"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
