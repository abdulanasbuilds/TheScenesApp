import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/marketplace/$productId")({
  beforeLoad: () => {
    throw redirect({ to: "/marketplace" });
  },
  component: () => null,
});
