import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Download, LockKeyhole, MessageSquareText, Users } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import { Badge, Card, CoverArt, buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { formatMinor, hasProductAccess, libraryItems } from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { SandboxNotice } from "@/features/commerce/ui";
import { formatDate } from "@/lib/utils";

export const Route = createFileRoute("/library/$slug")({
  loader: async ({ params }) => {
    await requireAuthenticatedViewer(`/library/${params.slug}`);
  },
  head: ({ params }) => ({
    meta: [{ title: `Open ${params.slug.replace(/-/g, " ")} — The Scenes` }],
  }),
  component: LibraryItemPage,
});

const kindLabels: Record<string, string> = {
  template: "Template",
  download: "Download",
  course: "Course",
  lesson: "Lesson",
  community: "Community",
  coaching: "Coaching",
};

function LibraryItemPage() {
  const { slug } = Route.useParams();
  const { state } = useCommerce();

  const product = state.products.find((item) => item.slug === slug || item.id === slug);
  const unlocked = product ? hasProductAccess(state.orders, product.id) : false;
  const owned = product
    ? libraryItems(state.products, state.orders).find((item) => item.product.id === product.id)
    : undefined;

  if (!product) {
    return (
      <MemberShell active="library">
        <div className="mx-auto max-w-2xl px-4 py-16">
          <Card className="p-8 text-center">
            <LockKeyhole className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              This item is not in your library
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              We could not find a listing for this link. Your library lists everything you have
              bought in this browser.
            </p>
            <Link to="/library" className={buttonClass("primary", "md", "mt-6")}>
              Back to your library
            </Link>
          </Card>
        </div>
      </MemberShell>
    );
  }

  if (!unlocked) {
    return (
      <MemberShell active="library">
        <div className="mx-auto max-w-2xl px-4 py-16">
          <Card className="p-8 text-center">
            <LockKeyhole className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              {product.title} is locked
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {owned?.revoked
                ? "This purchase was fully refunded, so access has ended. You can buy it again."
                : "A paid order unlocks this item. Buy it in the sandbox marketplace and it appears here."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link
                to="/marketplace/$productId"
                params={{ productId: product.slug }}
                className={buttonClass("primary", "md")}
              >
                Open in marketplace
              </Link>
              <Link to="/library" className={buttonClass("secondary", "md")}>
                Back to your library
              </Link>
            </div>
          </Card>
        </div>
      </MemberShell>
    );
  }

  return (
    <MemberShell active="library">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/library"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Your library
        </Link>

        <div className="mt-5 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <CoverArt
              seed={product.slug}
              hue={((product.title.charCodeAt(0) || 200) * 7) % 360}
              label={kindLabels[product.kind] ?? product.kind}
              className="h-48"
            />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge tone="indigo">{kindLabels[product.kind] ?? product.kind}</Badge>
              <Badge tone="green">Access active</Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-950">
              {product.title}
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600">{product.description}</p>

            {product.includes.length ? (
              <div className="mt-6">
                <h2 className="font-display text-base font-bold text-slate-950">What you have</h2>
                <ul className="mt-2 space-y-2 text-sm text-slate-700">
                  {product.includes.map((item) => (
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
          </div>

          <div>
            <Card className="p-5">
              <h2 className="font-display text-base font-bold text-slate-950">Your access</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Purchased</dt>
                  <dd className="text-slate-900">
                    {owned ? formatDate(owned.purchasedAt) : "In your library"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Order</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {owned?.order.reference ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Paid</dt>
                  <dd className="font-semibold text-slate-900">
                    {owned ? formatMinor(owned.paidMinor) : "—"}
                  </dd>
                </div>
              </dl>

              {product.deliveryUrl ? (
                <a
                  href={product.deliveryUrl}
                  className={buttonClass("primary", "md", "mt-4 w-full")}
                  rel="noreferrer noopener"
                  target="_blank"
                >
                  <Download className="h-4 w-4" /> Get your files
                </a>
              ) : null}

              {product.kind === "community" ? (
                <a href="/discussions" className={buttonClass("secondary", "md", "mt-2 w-full")}>
                  <Users className="h-4 w-4" /> Open the community
                </a>
              ) : null}

              {product.kind === "lesson" || product.kind === "course" ? (
                <a href="/discussions" className={buttonClass("secondary", "md", "mt-2 w-full")}>
                  <MessageSquareText className="h-4 w-4" /> Course discussion
                </a>
              ) : null}

              <div className="mt-4">
                <SandboxNotice />
              </div>
            </Card>
          </div>
        </div>
      </div>
    </MemberShell>
  );
}
