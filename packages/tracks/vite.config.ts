import react from "@vitejs/plugin-react";
import path, { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import dts from "vite-plugin-dts";
import { defineConfig } from "vitest/config";

const __dirname = dirname(fileURLToPath(import.meta.url));
const packageNodeModules = path.resolve(__dirname, "node_modules");

const trackEntries = {
  "genomebrowser-tracks": path.resolve(__dirname, "src/lib.ts"),
  ruler: path.resolve(__dirname, "src/ruler/index.ts"),
  bam: path.resolve(__dirname, "src/bam/index.ts"),
  dynseq: path.resolve(__dirname, "src/dynseq/index.ts"),
  bigbed: path.resolve(__dirname, "src/bigbed/index.ts"),
  repeatmasker: path.resolve(__dirname, "src/repeatmasker/index.ts"),
  bigwig: path.resolve(__dirname, "src/bigwig/index.ts"),
  bulkbed: path.resolve(__dirname, "src/bulkbed/index.ts"),
  cave: path.resolve(__dirname, "src/cave/index.ts"),
  ccre: path.resolve(__dirname, "src/ccre/index.ts"),
  clingen: path.resolve(__dirname, "src/clingen/index.ts"),
  dbsnp: path.resolve(__dirname, "src/dbsnp/index.ts"),
  clinvar: path.resolve(__dirname, "src/clinvar/index.ts"),
  gene: path.resolve(__dirname, "src/gene/index.ts"),
  methylc: path.resolve(__dirname, "src/methylc/index.ts"),
  shared: path.resolve(__dirname, "src/shared/index.ts"),
};

const trackAliases = Object.fromEntries(
  Object.entries(trackEntries)
    .filter(([name]) => name !== "genomebrowser-tracks")
    .map(([name, source]) => [`@weng-lab/genomebrowser-tracks/${name}`, source]),
);

export default defineConfig({
  test: {
    setupFiles: ["@weng-lab/render-probe/setup"],
    alias: {
      "@emotion/react": path.join(packageNodeModules, "@emotion/react"),
      "@emotion/styled": path.join(packageNodeModules, "@emotion/styled"),
      "@mui/material": path.join(packageNodeModules, "@mui/material"),
      "@weng-lab/genomebrowser": path.resolve(__dirname, "../core/src/lib.ts"),
      ...trackAliases,
      "@weng-lab/genomebrowser-tracks": trackEntries["genomebrowser-tracks"],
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
      entryRoot: "src",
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
