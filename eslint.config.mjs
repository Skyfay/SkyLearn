import js from "@eslint/js"
import { defineConfig, globalIgnores } from "eslint/config"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"
import tseslint from "typescript-eslint"

// Syntax-level rules only: `pnpm typecheck` covers types, so lint stays fast.
export default defineConfig([
  globalIgnores([
    "dist/**",
    ".wrangler/**",
    "**/node_modules/**",
    "src/client/components/ui/**",
    "src/client/paraglide/**",
    "src/client/routeTree.gen.ts",
    "src/worker/db/generated/**",
    "src/worker/db/generated-node/**",
    "src/worker/worker-configuration.d.ts",
    "e2e/.output/**",
    "test-results/**",
    "playwright-report/**",
    "docs/.vitepress/dist/**",
    "docs/.vitepress/cache/**",
    "mobile/content/**",
    "mobile/src/paraglide/**",
    "mobile/.expo/**",
    "mobile/android/**",
    "mobile/ios/**",
  ]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mjs,js}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // Metro reads its settings as CommonJS.
    files: ["mobile/*.config.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Playwright fixtures without dependencies are written as `async ({}, use) => …`.
    files: ["e2e/**/*.ts"],
    rules: { "no-empty-pattern": "off" },
  },
  {
    files: ["src/client/**/*.tsx", "mobile/src/**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "warn" },
  },
])
