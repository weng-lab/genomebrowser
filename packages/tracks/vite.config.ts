import react from "@vitejs/plugin-react";
import path from "node:path";
import dts from "vite-plugin-dts";
import { defineConfig } from "vitest/config";
import manifest from "./package.json" with { type: "json" };

const packageNodeModules = path.resolve(import.meta.dirname, "node_modules");

// Build and test the same public subpaths. The JSON schema ships as a file.
const trackEntries: Record<string, string> = {
  "genomebrowser-tracks": path.resolve(import.meta.dirname, "src/lib.ts"),
};
const trackAliases: Record<string, string> = {};
for (const [subpath, entry] of Object.entries(manifest.exports)) {
  if (subpath === "." || typeof entry === "string") {
    continue;
  }
  const name = subpath.slice(2);
  const source = path.resolve(import.meta.dirname, "src", name, "index.ts");
  trackEntries[name] = source;
  trackAliases[`${manifest.name}/${name}`] = source;
}

export default defineConfig({
  test: {
    setupFiles: ["@weng-lab/render-probe/setup"],
    alias: {
      "@emotion/react": path.join(packageNodeModules, "@emotion/react"),
      "@emotion/styled": path.join(packageNodeModules, "@emotion/styled"),
      "@mui/material": path.join(packageNodeModules, "@mui/material"),
      "@weng-lab/genomebrowser": path.resolve(import.meta.dirname, "../core/src/lib.ts"),
      ...trackAliases,
      [manifest.name]: trackEntries["genomebrowser-tracks"],
      react: path.join(packageNodeModules, "react"),
      "react-dom": path.join(packageNodeModules, "react-dom"),
    },
    server: {
      deps: {
        inline: ["zustand"],
      },
    },
  },
  plugins: [
    react(),
    dts({
      include: ["src"],
      tsconfigPath: "./tsconfig.app.json",
    }),
  ],
  build: {
    lib: {
      entry: trackEntries,
      name: "genomebrowser-tracks",
      fileName: (format, entryName) =>
        entryName === "genomebrowser-tracks" ? `${entryName}.${format}.js` : `${entryName}.js`,
      formats: ["es"],
    },
    rollupOptions: {
      external: (id) =>
        id === "react" ||
        id === "react-dom" ||
        id === "react/jsx-runtime" ||
        id === "zod" ||
        id === "@weng-lab/genomebrowser" ||
        id === "@weng-lab/genomic-reader" ||
        id.startsWith("@mui/") ||
        id.startsWith("@emotion/"),
      output: {
        sourcemapExcludeSources: true,
      },
    },
    sourcemap: true,
    cssCodeSplit: true,
    cssMinify: true,
  },
});
