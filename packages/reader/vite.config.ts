import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: "src/lib.ts",
      name: "genomicReader",
      fileName: (format) => `genomic-reader.${format}.js`,
      formats: ["es"],
    },
    sourcemap: true,
    rollupOptions: {
      external: ["zod"],
      output: {
        sourcemapExcludeSources: true,
      },
    },
  },
});
