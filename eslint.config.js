import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      ".cache",
      ".playwright",
      ".audit",
      // Local/generated output that never belongs to source review: Wrangler's bundled worker
      // cache, TanStack's scratch output and ad-hoc probe folders. Linting these made a full
      // `eslint .` run crawl through megabytes of generated bundles.
      ".wrangler",
      ".tanstack",
      ".tmp-webpush-probe",
      ".phase3-artifacts",
      "node_modules",
      "db/database.types.ts",
      // Generated design-variant artifacts. `.hallmark/` is scratch tooling output and
      // `src/{variants,routes/variants}` are transpiled prototype pages emitted by the variant
      // generator (they use `var` and runtime `jsx()` calls). They are not hand-maintained
      // application source, so they are excluded from lint rather than rewritten.
      ".hallmark",
      "src/variants",
      "src/routes/variants",
      // Scratch workspace for one-off brand-mark exploration. It is gitignored and holds hundreds
      // of generated SVG/PNG drafts, which made a full `eslint .` run crawl through non-source data.
      ".tmp-logo",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // TanStack route modules intentionally export route metadata alongside components.
    // The shared UI/store modules also intentionally export hooks and helper functions.
    files: [
      "src/routes/**/*.{ts,tsx}",
      "src/components/ui/index.tsx",
      "src/components/domain/cards.tsx",
      "src/store/app-store.tsx",
    ],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  eslintPluginPrettier,
);
