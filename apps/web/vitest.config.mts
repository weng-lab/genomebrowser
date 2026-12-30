import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Next.js accepts `server-only` in server code; tests import those modules directly.
    alias: {
      "server-only": fileURLToPath(new URL("node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    // Limit concurrent jsdom and service tests on CI runners.
    maxWorkers: Math.max(1, Math.min(6, availableParallelism() - 1)),
    // Live service tests can outlast the default five seconds on a slow CI machine.
    testTimeout: 15_000,
    exclude: [...configDefaults.exclude, "lint/**", "e2e/**"],
    setupFiles: ["@weng-lab/render-probe/setup", "./test/waitFor.setup.ts"],
    // Transform Clerk so the `server-only` alias and the `next/headers` mock reach it.
    server: { deps: { inline: ["@clerk/nextjs"] } },
  },
});
