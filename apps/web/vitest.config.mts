import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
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
    include: mode === "renders" ? ["debug/*.renders.tsx"] : ["test/**/*.test.{ts,tsx}"],
    setupFiles:
      mode === "renders"
        ? ["@weng-lab/render-probe/setup", "./test/waitFor.setup.ts"]
        : ["./test/waitFor.setup.ts"],
    // Transform Clerk so the `server-only` alias and the `next/headers` mock reach it.
    server: { deps: { inline: ["@clerk/nextjs"] } },
  },
}));
