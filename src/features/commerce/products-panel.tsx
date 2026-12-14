import { useState, type FormEvent } from "react";
import {
  Archive,
  ArrowUpRight,
  Eye,
  EyeOff,
  PackagePlus,
  PencilLine,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui";
import { useToast } from "@/store/app-store";
import type { Product, ProductKind } from "./contracts";
import { formatMinor, parseMoneyToMinor } from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading } from "./ui";

const kindLabels: Record<ProductKind, string> = {
  download: "Download",
  course: "Course",
  lesson: "Single lesson",
  bundle: "Bundle",
  template: "Template",
  live: "Live session",
  community: "Paid community",
};

const emptyDraft = {
  title: "",
  kind: "download" as ProductKind,
  price: "",
  compareAt: "",
  description: "",
  includes: "",
  deliveryUrl: "",
};

export function ProductsPanel() {
  const { state, createProduct, setProductStatus, updateProduct } = useCommerce();
  const { toast } = useToast();
  const [draft, setDraft] = useState(emptyDraft);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Product | null>(null);
  const [editPrice, setEditPrice] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const priceMinor = parseMoneyToMinor(draft.price);
    if (!draft.title.trim()) return setError("Give the product a name.");
    if (priceMinor === null || priceMinor < 0) return setError("Enter a valid price.");
    createProduct({
      title: draft.title,
      kind: draft.kind,
      description: draft.description,
      priceMinor,
      ...(parseMoneyToMinor(draft.compareAt)
        ? { compareAtMinor: parseMoneyToMinor(draft.compareAt) ?? undefined }
        : {}),
      ...(draft.deliveryUrl ? { deliveryUrl: draft.deliveryUrl } : {}),
      includes: draft.includes
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    });
    setDraft(emptyDraft);
    setError("");
    toast("Product saved as a draft", "Publish it when you are ready for buyers to see it.");
  };

  const saveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const priceMinor = parseMoneyToMinor(editPrice);
    if (priceMinor === null || priceMinor < 0) return setError("Enter a valid price.");
    updateProduct(editing.id, { priceMinor });
    setEditing(null);
    setError("");
    toast("Price updated");
  };

  const published = state.products.filter((product) => product.status === "published");
  const drafts = state.products.filter((product) => product.status !== "published");

  return (
    <div className="space-y-6">
      <PanelHeading
        title="Digital products"
        description="Sell downloads, templates, bundles, recorded courses, single lessons and paid communities. A product is invisible to buyers until you publish it."
      />

      <Card className="p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
          <PackagePlus className="h-4 w-4 text-indigo-700" aria-hidden="true" /> New product
        </h3>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          <Field label="Product name" htmlFor="product-title" required>
            <Input
              id="product-title"
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              placeholder="e.g. Content Systems Toolkit"
            />
          </Field>
          <Field label="Type" htmlFor="product-kind">
            <Select
              id="product-kind"
              value={draft.kind}
              onChange={(event) => setDraft({ ...draft, kind: event.target.value as ProductKind })}
            >
              {Object.entries(kindLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Price (GH₵)"
            htmlFor="product-price"
            required
            hint="Use 0 to make it free (for example a free community)."
          >
            <Input
              id="product-price"
              inputMode="decimal"
              value={draft.price}
              onChange={(event) => setDraft({ ...draft, price: event.target.value })}
              placeholder="180"
            />
          </Field>
          <Field label="Compare-at price (optional)" htmlFor="product-compare-at">
            <Input
              id="product-compare-at"
              inputMode="decimal"
              value={draft.compareAt}
              onChange={(event) => setDraft({ ...draft, compareAt: event.target.value })}
              placeholder="240"
            />
          </Field>
          <Field label="Description" htmlFor="product-description" className="sm:col-span-2">
            <Textarea
              id="product-description"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              placeholder="What the buyer gets and who it is for."
            />
          </Field>
          <Field
            label="What is included"
            htmlFor="product-includes"
            hint="Comma separated. Each item becomes a bullet on the product page."
          >
            <Input
              id="product-includes"
              value={draft.includes}
              onChange={(event) => setDraft({ ...draft, includes: event.target.value })}
              placeholder="Notion board, checklist, templates"
            />
          </Field>
          <Field
            label="Delivery link (optional)"
            htmlFor="product-delivery"
            hint="Shown to the buyer after a paid sandbox order."
          >
            <Input
              id="product-delivery"
              value={draft.deliveryUrl}
              onChange={(event) => setDraft({ ...draft, deliveryUrl: event.target.value })}
              placeholder="https://…"
            />
          </Field>
          {error ? (
            <div className="sm:col-span-2">
              <InlineError>{error}</InlineError>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit">
              <Plus className="h-4 w-4" /> Save product
            </Button>
          </div>
        </form>
      </Card>

      {state.products.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="No products yet"
            description="Create your first product above. In the sandbox preview you can publish it and complete a test checkout in under a minute."
            helperText="Nothing is fabricated here: the catalogue starts empty."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-950">
              Catalogue ({state.products.length})
            </h3>
            <p className="text-xs text-slate-500">
              {published.length} published · {drafts.length} draft/archived
            </p>
          </div>
          <div className="grid gap-3">
            {state.products.map((product) => (
              <Card key={product.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold text-slate-950">{product.title}</h4>
                      <Badge tone="outline">{kindLabels[product.kind]}</Badge>
                      <Badge
                        tone={
                          product.status === "published"
                            ? "green"
                            : product.status === "draft"
                              ? "amber"
                              : "slate"
                        }
                      >
                        {product.status === "published"
                          ? "Published"
                          : product.status === "draft"
                            ? "Draft"
                            : "Archived"}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 max-w-xl text-sm text-slate-600">
                      {product.description || "No description yet."}
                    </p>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {formatMinor(product.priceMinor)}
                      {product.compareAtMinor ? (
                        <span className="ml-2 text-xs font-normal text-slate-400 line-through">
                          {formatMinor(product.compareAtMinor)}
                        </span>
                      ) : null}
                      <span className="ml-3 text-xs font-normal text-slate-500">
                        {product.sales} sold
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditing(product);
                        setEditPrice(String(product.priceMinor / 100));
                      }}
                    >
                      <PencilLine className="h-3.5 w-3.5" /> Price
                    </Button>
                    {product.status === "published" ? (
                      <>
                        <a
                          href={`/marketplace/${product.slug}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setProductStatus(product.id, "archived");
                            toast(
                              "Product archived",
                              "It is no longer visible in the marketplace.",
                            );
                          }}
                        >
                          <Archive className="h-3.5 w-3.5" /> Archive
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => {
                          setProductStatus(product.id, "published");
                          toast("Product published", "It is now listed in the marketplace.");
                        }}
                      >
                        <EyeOn /> Publish
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {editing ? (
        <Card className="border-indigo-200 p-5">
          <form onSubmit={saveEdit} className="flex flex-wrap items-end gap-3">
            <Field label={`New price for ${editing.title} (GH₵)`} htmlFor="edit-price">
              <Input
                id="edit-price"
                inputMode="decimal"
                value={editPrice}
                onChange={(event) => setEditPrice(event.target.value)}
              />
            </Field>
            <Button type="submit" size="sm">
              Save price
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </form>
          {error ? <InlineError>{error}</InlineError> : null}
        </Card>
      ) : null}
    </div>
  );
}

function EyeOn() {
  return <EyeOff className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />;
}
