import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The simulations guard runs with the normal suite on purpose: a check that
    // the harnesses cannot reach the database is worthless if it only runs when
    // somebody remembers to run the harnesses.
    //
    // `components/` is in the list because a test file that exists and never
    // runs is worse than no test at all — it reads as covered. Only pure
    // helpers live there (event lines, formatters); anything needing a DOM
    // would need an environment set here first.
    include: ["lib/**/*.test.ts", "components/**/*.test.ts", "simulations/**/*.test.ts", "bots/**/*.test.ts"],
    // The logs live in memory under test; each test starts with none.
    setupFiles: ["lib/testing/setup.ts"],
  },
  // Components are rendered to a string in a few tests (no DOM needed), so
  // their JSX has to compile here the way Next compiles it.
  esbuild: { jsx: "automatic" },
  resolve: {
    // Mirror the `@/*` alias from tsconfig. Engine tests use relative imports and
    // never needed it, but anything reaching into app-facing modules (the balance
    // catalog, for one) hits `@/` on the way in.
    alias: { "@": path.resolve(__dirname) },
  },
});
