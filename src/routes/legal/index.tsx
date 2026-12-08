import { createFileRoute } from "@tanstack/react-router";
import { getLegalHead } from "@/features/legal/content";
import { LegalCenterPage } from "@/features/legal/legal-page";

export const Route = createFileRoute("/legal/")({
  head: () => getLegalHead("legal"),
  component: LegalCenterPage,
});
