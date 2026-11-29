import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/variants/call-sheet")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
