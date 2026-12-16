import path from "node:path"
import { defineConfig } from "vitest/config"

// Unit tests for pure code (src/shared, the content build, later exercise builders and scoring). No Worker runtime.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src/client"),
      "@shared": path.resolve(import.meta.dirname, "src/shared"),
    },
  },
  test: { include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
})
