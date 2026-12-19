import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["tests/**/*.test.ts"],
    // Node environment: domain tests have no DOM dependency; jsdom is not installed.
    environment: "node",
    // Globals off: tests import describe/it/expect from "vitest" directly, so no ambient globals
    // types are injected. next build type-checks non-test files under tests/ but filters out
    // diagnostics in files named *.test.* / *.spec.*, so type-level checks live in non-test modules.
    globals: false,
    // Exit zero when no test files exist; the scaffold has no tests yet.
    passWithNoTests: true,
  },
});
