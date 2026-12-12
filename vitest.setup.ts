/*
 * Vitest setup — runs before every test file.
 *
 * - Loads .env.local so `src/lib/env.ts` passes validation at import time.
 *   In CI, env vars come from the workflow; this loader is a no-op there.
 * - Extends `expect` with @testing-library/jest-dom matchers (`toBeInTheDocument`,
 *   `toHaveTextContent`, etc.) so component tests can use them.
 *
 * Per-test environment: tests default to `node` (fast, no DOM). Files that
 * need a browser-like environment opt in via `// @vitest-environment jsdom`
 * at the top of the file. See vitest.config.ts.
 */
import { config } from "dotenv";
import path from "node:path";
import "@testing-library/jest-dom/vitest";

config({ path: path.resolve(process.cwd(), ".env.local") });
