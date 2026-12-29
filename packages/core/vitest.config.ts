import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "coverage",
    },
    include: mode === "renders" ? ["debug/*.renders.tsx"] : ["test/**/*.test.{ts,tsx}"],
    setupFiles: mode === "renders" ? ["@weng-lab/render-probe/setup"] : [],
  },
}));
