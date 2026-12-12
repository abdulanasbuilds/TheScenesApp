import { defineConfig, loadEnv, type ConfigEnv, type PluginOption, type UserConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";

async function config({ mode, command }: ConfigEnv): Promise<UserConfig> {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const envDefine: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    envDefine[`import.meta.env.${key}`] = JSON.stringify(value);
    // Runtime readers (env.server, Supabase client, rate-limit config) read the process environment.
    // Vite loads `.env*` into `import.meta.env` but not into `process.env`, so publish the loaded
    // values here for development and preview. A real environment variable always wins, which keeps
    // the hosting dashboard and CI authoritative over a local file.
    if (process.env[key] === undefined) process.env[key] = value;
  }

  const plugins: PluginOption[] = [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // The marketing screenshot script runs the app as a client-rendered shell so its capture hook
      // (a browser-only `window` value) is visible to route loaders. Only that script sets the flag;
      // a normal dev server, preview and production build keep server rendering.
      ...(process.env.CAPTURE_CLIENT_ONLY === "1" ? { spa: { enabled: true } } : {}),
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/*.server.*", "**/server/**"],
          specifiers: ["@tanstack/react-start/server-only"],
        },
      },
      server: { entry: "src/server" },
    }),
    viteReact(),
  ];

  if (command === "build") {
    const { nitro } = await import("nitro/vite");
    plugins.push(nitro({ preset: "cloudflare-module" }));
  }

  return {
    define: envDefine,
    css: { transformer: "lightningcss" as const },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    server: {
      host: "127.0.0.1",
      port: 5000,
      strictPort: true,
    },
    ssr: {
      noExternal: ["@tanstack/react-start"],
    },
    plugins,
  };
}

export default defineConfig(config);
