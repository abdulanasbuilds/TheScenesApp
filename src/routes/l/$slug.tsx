import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CoverArt, buttonClass } from "@/components/ui";
import { formatMinor } from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { SandboxNotice } from "@/features/commerce/ui";

export const Route = createFileRoute("/l/$slug")({
  head: () => ({ meta: [{ title: "Creator page — The Scenes" }] }),
  component: LandingPageRoute,
});

function LandingPageRoute() {
  const { slug } = Route.useParams();
  const { state, recordLandingVisit, recordLandingConversion } = useCommerce();
  const page = state.landingPages.find((item) => item.slug === slug && item.published);
  const product = page
    ? state.products.find((item) => item.id === page.productIds[0] && item.status === "published")
    : undefined;
  const recorded = useRef(false);

  useEffect(() => {
    if (!page || recorded.current) return;
    recorded.current = true;
    recordLandingVisit(page.id);
  }, [page, recordLandingVisit]);

  if (!page) {
    return (
      <PublicShell active="/marketplace">
        <div className="mx-auto max-w-2xl px-4 py-20">
          <Card className="p-8 text-center">
            <Sparkles className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">
              This page is not published
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              The creator may have unpublished it. The marketplace still lists everything currently
              on sale.
            </p>
            <Link to="/marketplace" className={buttonClass("primary", "md", "mt-6")}>
              Browse the marketplace
            </Link>
          </Card>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell active="/marketplace">
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div>
            <Badge tone="indigo">{state.settings.storeName}</Badge>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
              {page.headline}
            </h1>
            {page.subheadline ? (
              <p className="mt-4 text-lg leading-8 text-slate-600">{page.subheadline}</p>
            ) : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {product ? (
                <Link
                  to="/marketplace/$productId"
                  params={{ productId: product.slug }}
                  onClick={() => recordLandingConversion(page.id)}
                  className={buttonClass("primary", "lg")}
                >
                  Get {product.title}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link to="/marketplace" className={buttonClass("primary", "lg")}>
                  See what is available
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              <span className="text-sm text-slate-500">
                {product ? formatMinor(product.priceMinor) : "Browse the catalogue"}
              </span>
            </div>
            <ul className="mt-6 space-y-2 text-sm text-slate-700">
              {(product?.includes ?? []).map((item) => (
                <li key={item} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <CoverArt
              seed={page.slug}
              hue={(page.title.charCodeAt(0) * 9) % 360}
              label={product?.title ?? page.title}
              className="h-72"
            />
            <div className="mt-4">
              <SandboxNotice />
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
