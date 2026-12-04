import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/variants/night-studio")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
