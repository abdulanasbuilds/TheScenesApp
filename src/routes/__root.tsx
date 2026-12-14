import type { ReactNode } from "react";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  redirect,
} from "@tanstack/react-router";
import { PostHogProvider } from "@posthog/react";
import { BrandMark } from "@/components/brand/brand-mark";
import { InternalNavigationBridge } from "@/components/internal-navigation-bridge";
import { ConnectivityBanner, DegradedNotice } from "@/components/feedback/route-states";
import { getCurrentViewer } from "@/features/auth/auth.functions";
import { signedInRedirectTarget } from "@/features/auth/lock";
import { getConnectedCatalog, getLearningState } from "@/features/learning/learning.functions";
import { getNotificationUnreadCount } from "@/features/notifications/notifications.functions";
import { resolveRuntimeConfiguration } from "@/features/shared/runtime-mode";
import { getPwaRuntimeMode } from "@/features/shared/setup.functions";
import { PwaExperience } from "@/features/pwa/pwa-experience";
import { AppProvider, ToastProvider } from "@/store/app-store";
import appCss from "../styles.css?url";
import nativeShellCss from "../native-shell.css?url";

export const Route = createRootRoute({
  loader: async ({ location }) => {
    const [configuration, pwaResult] = await Promise.all([
      resolveRuntimeConfiguration(),
      getPwaRuntimeMode({ data: undefined }),
    ]);
    const pwaMode = pwaResult.ok ? pwaResult.data : ("retire" as const);
    const { dataMode } = configuration;

    if (dataMode === "fixtures") {
      return {
        dataMode,
        configuration,
        viewer: null,
        catalog: null,
        learningState: null,
        notificationSummary: null,
        degraded: [] as string[],
        pwaMode,
      } as const;
    }
    const [viewerResult, catalogResult, learningResult, notificationResult] = await Promise.all([
      getCurrentViewer({ data: undefined }),
      getConnectedCatalog({ data: {} }),
      getLearningState({ data: {} }),
      getNotificationUnreadCount({ data: undefined }),
    ]);
    const degraded: string[] = [];
    if (!viewerResult.ok) degraded.push("your account");
    if (!catalogResult.ok) degraded.push("the catalogue");
    if (!learningResult.ok) degraded.push("your learning progress");
    if (!notificationResult.ok) degraded.push("notifications");
    const viewer = viewerResult.ok ? viewerResult.data : null;
    // Keep a signed-in member inside the app: the public marketing and account-entry pages are not
    // part of an authenticated session. This is navigation, not authorization — protected routes
    // still re-verify the session on the server.
    const lockedTarget = signedInRedirectTarget(location.pathname, Boolean(viewer));
    if (lockedTarget) throw redirect({ href: lockedTarget });
    return {
      dataMode,
      configuration,
      viewer,
      catalog: catalogResult.ok ? catalogResult.data : null,
      learningState: learningResult.ok
        ? learningResult.data
        : { enrolledCourseIds: [], completedLessonIds: [] },
      notificationSummary: notificationResult.ok ? notificationResult.data : { unreadCount: 0 },
      degraded,
      pwaMode,
    } as const;
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      {
        name: "description",
        content:
          "The Scenes is where creators build communities, teach what they know, and get paid for it. Discover communities, courses, events and digital products.",
      },
      { name: "theme-color", content: "#4338ca" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "The Scenes" },
      { title: "The Scenes — Learn, build and belong" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: nativeShellCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/svg+xml", href: "/icons/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/icon-192.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/icons/apple-touch-icon.png" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
});

function RootComponent() {
  const {
    dataMode,
    configuration,
    viewer,
    catalog,
    learningState,
    notificationSummary,
    degraded,
    pwaMode,
  } = Route.useLoaderData();

  // Fail closed whenever the server could not resolve a valid configuration. This covers both an
  // invalid value and a connected deployment with missing variables, so production never silently
  // falls back to an unguarded fixture application.
  if (!configuration.ok) {
    return (
      <RootDocument>
        <ConfigurationNotice />
      </RootDocument>
    );
  }

  return (
    <RootDocument>
      <ToastProvider>
        <AppProvider
          viewer={viewer}
          dataMode={dataMode}
          connectedCatalog={catalog}
          learningState={learningState}
          notificationSummary={notificationSummary}
        >
          <InternalNavigationBridge />
          <a
            href="#main-content"
            className="fixed top-3 left-3 z-[100] -translate-y-20 rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-transform focus:translate-y-0"
          >
            Skip to content
          </a>
          <ConnectivityBanner />
          <DegradedNotice sources={degraded} />
          <Outlet />
          <PwaExperience mode={pwaMode} />
        </AppProvider>
      </ToastProvider>
    </RootDocument>
  );
}

function ConfigurationNotice() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-16"
    >
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
        <BrandMark className="mx-auto block h-12 text-indigo-700" title="The Scenes" />
        <p className="mt-6 text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
          The Scenes
        </p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
          A better place to learn is almost ready.
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          We are preparing the account and learning services for launch. Sign-ups will open as soon
          as everything is connected and ready to protect your account and progress.
        </p>
        <p className="mt-6 text-xs font-medium text-slate-500">
          Thank you for your patience. The Scenes
        </p>
      </div>
    </main>
  );
}

const rawPosthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
const posthogToken =
  typeof rawPosthogToken === "string" && rawPosthogToken.trim()
    ? rawPosthogToken.trim()
    : undefined;
const rawPosthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST;
const posthogHost =
  typeof rawPosthogHost === "string" && rawPosthogHost.trim()
    ? rawPosthogHost.trim()
    : "https://us.i.posthog.com";

// Only emit a browser console warning on the client in development when the token is unconfigured.
// This matches the server-side missing-token handling, which warns rather than errors: a missing
// analytics token must never be reported as a runtime page error.
if (typeof window !== "undefined" && !posthogToken && import.meta.env.DEV) {
  console.warn(
    "VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This warning stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  // Skip PostHogProvider when the project token is missing instead of passing an empty apiKey.
  const content = posthogToken ? (
    <PostHogProvider
      apiKey={posthogToken}
      options={{
        api_host: posthogHost,
        ui_host: posthogHost.includes("eu.") ? "https://eu.posthog.com" : "https://us.posthog.com",
        defaults: "2026-08-30",
        capture_exceptions: true,
        debug: import.meta.env.DEV,
        // Adds X-POSTHOG-SESSION-ID and X-POSTHOG-DISTINCT-ID to same-origin requests so server-side
        // events join the same session. Guarded for SSR, where window is undefined.
        tracing_headers: typeof window !== "undefined" ? [window.location.hostname] : [],
      }}
    >
      {children}
    </PostHogProvider>
  ) : (
    children
  );

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen bg-slate-50 text-slate-900">
        {content}
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="text-xs font-semibold tracking-[0.18em] text-indigo-600 uppercase">
        404 — Scene not found
      </p>
      <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-900">
        This page has left the stage.
      </h1>
      <p className="mt-2 max-w-md text-slate-600">
        The link may be broken, or the page may have moved. Try the homepage or explore what the
        community is building right now.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          to="/"
          className="rounded-full bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
        >
          Back home
        </Link>
        <Link
          to="/explore"
          search={{ q: "", category: "all", sort: "featured" }}
          className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:border-slate-400"
        >
          Explore communities
        </Link>
      </div>
    </div>
  );
}
