import { createFileRoute } from "@tanstack/react-router";
import { getLegalDocument } from "@/features/legal/content";
import { getLegalHead } from "@/features/legal/content";
import { LegalDocumentPage, LegalNotFound } from "@/features/legal/legal-page";

export const Route = createFileRoute("/legal/$document")({
  head: ({ params }) => getLegalHead(params.document),
  component: LegalDocumentRoute,
});

function LegalDocumentRoute() {
  const { document: slug } = Route.useParams();
  const document = getLegalDocument(slug);
  return document ? <LegalDocumentPage document={document} /> : <LegalNotFound />;
}
