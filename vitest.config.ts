import { defineConfig } from "vitest/config";
import path from "node:path";

/*
 * Vitest config.
 * Unit tests live next to source (`*.test.ts`) or in `tests/` for integration.
 * CI runs `vitest run` non-interactively.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
    exclude: ["node_modules", ".next", "the original prototype**"],
    setupFiles: ["./vitest.setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // `server-only` is a Next.js runtime guard that fails to resolve in
      // Node. Point it at an empty shim so modules marked `server-only`
      // can still be unit-tested for their pure logic.
      "server-only": path.resolve(__dirname, "vitest.server-only-shim.ts"),
    },
  },
});
