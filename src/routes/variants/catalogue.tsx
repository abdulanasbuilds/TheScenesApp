import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/variants/catalogue")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
