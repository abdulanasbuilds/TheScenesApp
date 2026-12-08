import type { ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, FileText, ShieldAlert } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { legalDocuments, type LegalDocument } from "./content";

const slugLabels: Record<string, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Notice",
  "community-guidelines": "Community Guidelines",
  "reporting-and-moderation": "Reporting & Moderation",
  "account-deletion": "Account deletion",
  copyright: "Copyright",
  "creator-terms": "Creator Terms",
};

export function LegalCenterPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <a
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to The Scenes
        </a>
        <div className="mt-8 max-w-3xl">
          <p className="text-xs font-bold tracking-[0.14em] text-indigo-700 uppercase">
            The Scenes
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            Legal &amp; policies
          </h1>
          <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
            Clear information about using The Scenes, your privacy, community standards and how to
            raise a concern.
          </p>
        </div>

        <aside
          className="mt-8 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950 sm:p-5"
          aria-label="Policy review status"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Prepared for owner and legal review.</strong> These pages reflect features and
            integrations found in the current codebase. The operator’s legal identity, jurisdiction,
            production data practices and formal notice processes still need confirmation. Do not
            treat an unavailable feature as a service commitment.
          </p>
        </aside>

        <nav
          className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="Legal documents"
        >
          {legalDocuments.map((document) => (
            <a
              key={document.slug}
              href={`/legal/${document.slug}`}
              className="group flex min-h-32 flex-col rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            >
              <span className="flex items-center justify-between gap-3">
                <FileText className="h-5 w-5 text-indigo-700" aria-hidden="true" />
                {document.status === "not-in-effect" ? (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                    Not in effect
                  </span>
                ) : null}
              </span>
              <span className="mt-4 font-display text-lg font-bold tracking-tight text-slate-950 group-hover:text-indigo-800">
                {document.title}
              </span>
              <span className="mt-1 text-sm leading-5 text-slate-600">{document.summary}</span>
            </a>
          ))}
        </nav>

        <p className="mt-10 border-t border-slate-200 pt-6 text-sm leading-6 text-slate-600">
          Need help or want to raise a privacy or safety concern? Email{" "}
          <a
            className="font-semibold text-indigo-700 underline underline-offset-2"
            href="mailto:help@thescenes.app"
          >
            help@thescenes.app
          </a>
          . Please do not include passwords, sign-in codes or recovery links.
        </p>
      </div>
    </PublicShell>
  );
}

export function LegalDocumentPage({ document }: { document: LegalDocument }) {
  return (
    <PublicShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <a
          href="/legal"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All legal &amp; policies
        </a>

        <div className="mt-7 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
          <article className="min-w-0">
            {document.status === "not-in-effect" ? (
              <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-950">
                Not in effect — creator monetization, checkout and payouts are not available. This
                page is informational and is not an agreement.
              </div>
            ) : (
              <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                Prepared for owner and legal review. This page is based on the current codebase;
                operator details, production practices and applicable legal requirements still need
                confirmation.
              </div>
            )}

            <p className="text-xs font-bold tracking-[0.14em] text-indigo-700 uppercase">
              Legal centre
            </p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
              {document.title}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">{document.summary}</p>

            <nav
              className="mt-8 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
              aria-label="On this page"
            >
              <h2 className="text-sm font-bold text-slate-900">On this page</h2>
              <ol className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {document.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="text-sm leading-6 text-indigo-700 underline decoration-indigo-200 underline-offset-2 hover:decoration-indigo-700"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="mt-10 divide-y divide-slate-200 border-t border-slate-200">
              {document.sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24 py-7 sm:py-9">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950">
                    {section.title}
                  </h2>
                  <div className="mt-4 space-y-4 text-[15px] leading-7 text-slate-700">
                    {section.paragraphs.map((paragraph, index) => (
                      <p key={`${section.id}-${index}`}>{paragraph}</p>
                    ))}
                    {section.bullets ? (
                      <ul className="list-disc space-y-2 pl-6 marker:text-indigo-600">
                        {section.bullets.map((bullet) => (
                          <li key={bullet}>{bullet}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600">
              Questions? Contact{" "}
              <a
                className="font-semibold text-indigo-700 underline underline-offset-2"
                href="mailto:help@thescenes.app"
              >
                help@thescenes.app
              </a>
              . This mailbox is a contact route, not an emergency service or a promise of a specific
              response time.
            </div>
          </article>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav
              className="rounded-xl border border-slate-200 bg-white p-5"
              aria-label="Legal centre navigation"
            >
              <h2 className="text-sm font-bold text-slate-900">Legal centre</h2>
              <ul className="mt-3 space-y-1">
                {legalDocuments.map((item) => (
                  <li key={item.slug}>
                    <a
                      href={`/legal/${item.slug}`}
                      aria-current={item.slug === document.slug ? "page" : undefined}
                      className={`flex items-start justify-between gap-2 rounded-lg px-3 py-2 text-sm leading-5 ${
                        item.slug === document.slug
                          ? "bg-indigo-50 font-semibold text-indigo-800"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                      }`}
                    >
                      <span>{slugLabels[item.slug] ?? item.title}</span>
                      {item.status === "not-in-effect" ? (
                        <span className="shrink-0 text-[10px] font-semibold text-amber-800">
                          Inactive
                        </span>
                      ) : null}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-4 rounded-xl bg-slate-100 p-5">
              <p className="text-sm font-bold text-slate-900">Looking for support?</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Visit the Help Centre or send a note to our support address.
              </p>
              <a
                href="/help"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
              >
                Help Centre <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}

export function LegalNotFound({ children }: { children?: ReactNode }) {
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <p className="text-xs font-bold tracking-[0.14em] text-indigo-700 uppercase">
          Legal centre
        </p>
        <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-950">
          {children ?? "We couldn’t find that policy."}
        </h1>
        <p className="mt-3 leading-7 text-slate-600">Choose a document from the legal centre.</p>
        <a className="mt-6 inline-flex font-semibold text-indigo-700 underline" href="/legal">
          Browse legal &amp; policies
        </a>
      </div>
    </PublicShell>
  );
}
