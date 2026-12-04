import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/pricing")({
  beforeLoad: () => {
    throw redirect({ href: "/register" });
  },
  head: () => ({ meta: [{ title: "Get started free — The Scenes" }] }),
  component: () => null,
});
