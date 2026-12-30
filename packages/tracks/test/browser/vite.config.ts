import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type ViteDevServer } from "vite";
import { singleRecordBigBed } from "../fixtures/bigBed.ts";
import { transcriptFile } from "../fixtures/gene.ts";

// TCAG repeated over chr1, with the scored [200, 260) block soft-masked.
const reference = Buffer.alloc(49 + 3000);
reference.writeUInt32LE(0x1a412743, 0);
reference.writeUInt32LE(1, 8);
reference[16] = 4;
reference.write("chr1", 17);
reference.writeUInt32LE(25, 21);
reference.writeUInt32LE(12000, 25);
reference.writeUInt32LE(1, 33);
reference.writeUInt32LE(200, 37);
reference.writeUInt32LE(60, 41);
reference.fill(0x1b, 49);

const fixture = (path: string) => readFileSync(resolve(import.meta.dirname, "../fixtures", path));
const files = new Map<string, Uint8Array>([
  ["/scores.bw", fixture("../../../reader/test/fixtures/bigwig/basic.bw")],
  ["/peaks.bb", fixture("../../../reader/test/fixtures/bigbed/basic.bb")],
  ["/reference.2bit", reference],
  ["/reads.bam", fixture("reads.bam")],
  ["/reads.bam.bai", fixture("reads.bam.bai")],
  ["/sparse.bw", fixture("sparse.bw")],
  ["/genes.bb", transcriptFile()],
  [
    "/packed.bb",
    singleRecordBigBed(["left"], {
      start: 290,
      end: 310,
      standardColumns: 4,
      additionalRecords: [
        ...Array(2).fill({ start: 290, end: 310, columns: ["left"] }),
        { start: 345, end: 355, columns: ["middle"] },
        ...Array(4).fill({ start: 390, end: 410, columns: ["right"] }),
      ],
    }),
  ],
]);

// Use the same fixture routes for the manual Vite page and the bundled test page.
function serveFixtures({ middlewares }: Pick<ViteDevServer, "middlewares">) {
  middlewares.use((req, res, next) => {
    if (req.url === "/broken.2bit") {
      res.writeHead(404).end();
      return;
    }
    const bytes = files.get(req.url ?? "");
    if (!bytes) return next();
    if (req.url?.endsWith(".bai") && !req.headers.range) {
      res.end(bytes);
      return;
    }
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
    if (!range || Number(range[1]) >= bytes.length) {
      res.writeHead(416).end();
      return;
    }
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), bytes.length - 1);
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
      "Content-Type": "application/octet-stream",
    });
    res.end(bytes.subarray(start, end + 1));
  });
}

export default defineConfig({
  resolve: {
    dedupe: ["react", "react-dom", "@emotion/react", "@emotion/styled"],
    alias: {
      "@weng-lab/genomebrowser": resolve(import.meta.dirname, "../../../core/src/lib.ts"),
      "@weng-lab/genomic-reader": resolve(import.meta.dirname, "../../../reader/src/lib.ts"),
    },
  },
  build: { outDir: "../../node_modules/.vite/track-browser/site", emptyOutDir: true },
  plugins: [
    react(),
    {
      name: "genomic-fixtures",
      configureServer: serveFixtures,
      configurePreviewServer: serveFixtures,
    },
  ],
});
