import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const requests = [];
const scores = await readFile(
  new URL("../../../reader/test/fixtures/bigwig/basic.bw", import.meta.url),
);
// A real 2bit file: TCAG repeated over chr1, with the scored [200,260) block soft-masked.
const reference = Buffer.alloc(49 + 3000, 0);
reference.writeUInt32LE(0x1a412743, 0);
reference.writeUInt32LE(1, 8);
reference[16] = 4;
reference.write("chr1", 17);
reference.writeUInt32LE(25, 21);
reference.writeUInt32LE(12000, 25);
reference.writeUInt32LE(1, 33);
reference.writeUInt32LE(200, 37);
reference.writeUInt32LE(60, 41);
// dnaSize, nBlockCount, maskBlockCount, maskStart, maskSize, reserved = 24 bytes.
reference.fill(0x1b, 49);
const server = await createServer({
  configFile: false,
  root,
  plugins: [
    react(),
    {
      name: "genomic-fixtures",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!["/scores.bw", "/reference.2bit", "/broken.2bit"].includes(req.url)) return next();
          requests.push(req.url);
          if (req.url === "/broken.2bit") {
            res.statusCode = 404;
            res.end();
            return;
          }
          const bytes = req.url === "/scores.bw" ? scores : reference;
          const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
          assert.ok(match, "Reader must use HTTP range requests");
          const start = Number(match[1]);
          const end = Math.min(Number(match[2]), bytes.length - 1);
          res.writeHead(206, {
            "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
            "Content-Type": "application/octet-stream",
          });
          res.end(bytes.subarray(start, end + 1));
        });
      },
    },
  ],
  resolve: {
    dedupe: ["react", "react-dom", "@emotion/react", "@emotion/styled"],
    alias: {
      "@weng-lab/genomebrowser": fileURLToPath(
        new URL("../../../core/src/lib.ts", import.meta.url),
      ),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 0,
    fs: { allow: [fileURLToPath(new URL("../../../..", import.meta.url))] },
  },
});

const glyphSelector = '#dynseq g[transform*="scale("] > path';
let browser;

try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const letters = (present) =>
    page.waitForFunction(
      ({ selector, expected }) =>
        Boolean(document.querySelector(selector)) === expected &&
        !document.querySelector('#dynseq [role="progressbar"]'),
      { selector: glyphSelector, expected: present },
    );
  const sameSignal = () =>
    // Compare scientific SVG paths, including clamp indicators, independently of generated IDs.
    page.waitForFunction((selector) => {
      const plot = (id) =>
        document.querySelector(`${id} rect[fill="transparent"][pointer-events="none"]`)
          ?.parentElement;
      const a = plot("#dynseq");
      const b = plot("#bigwig");
      return Boolean(a && b && a.innerHTML === b.innerHTML && !document.querySelector(selector));
    }, glyphSelector);

  await page.goto(`http://127.0.0.1:${address.port}`);
  await sameSignal();
  assert.equal(
    requests.filter((url) => url.endsWith(".2bit")).length,
    0,
    "Wide signal must not request sequence",
  );
  await click("Sequence");
  await letters(true);
  assert.ok(requests.includes("/reference.2bit"));
  const geometry = await page.evaluate((selector) => {
    const glyph = document.querySelector(selector).parentElement;
    const cell = glyph.parentElement.querySelector("rect");
    return {
      height: glyph.transform.baseVal.consolidate().matrix.d * 100,
      width: Number(cell.getAttribute("width")),
      viewport: document.querySelector("#dynseq").getBoundingClientRect().width,
    };
  }, glyphSelector);
  assert.ok(
    Math.abs(geometry.width - (geometry.viewport - 100) / 100) < 0.1,
    "Sparse glyphs occupy one genomic base",
  );
  assert.ok(
    Math.abs(geometry.height - 80) < 0.001,
    "Offscreen outliers must not flatten visible letters",
  );
  // Drag before resizing queues a refetch. At 100 bases per 1,000 pixels, a
  // 50-pixel drag moves the window five bases. Drag back from empty title space.
  const title = page.getByRole("region", { name: "Dynseq" }).getByText("Signal (full)");
  const dragTitle = async (offset, distance, interrupt) => {
    await title.hover();
    const box = await title.boundingBox();
    const x = box.x + box.width / 2 + offset;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + distance, y, { steps: 5 });
    if (interrupt) {
      await expect(title).toHaveCSS("cursor", "grabbing");
      await title.dispatchEvent(interrupt, { pointerId: 1 });
      await expect(title).toHaveCSS("cursor", "grab");
    }
    await page.mouse.up();
  };
  for (const interrupt of ["pointercancel", "lostpointercapture"]) {
    await dragTitle(-150, -50, interrupt);
    await expect(page.getByText("190:290", { exact: true })).toBeVisible();
  }
  await dragTitle(0, -50);
  await page.getByText("195:295", { exact: true }).waitFor();
  await dragTitle(-150, 50);
  await page.getByText("190:290", { exact: true }).waitFor();

  await click("Clamp");
  await click("Hide letters");
  await letters(false);
  await sameSignal();
  await click("Show letters");
  await letters(true);
  const sequenceRequests = requests.filter((url) => url.endsWith(".2bit")).length;
  await click("Buffer width");
  await letters(true);
  await page.waitForLoadState("networkidle");
  await click("Narrow");
  await letters(false);
  await sameSignal();
  await click("Buffer width");
  await letters(false);
  await page.waitForLoadState("networkidle");
  await click("Expand");
  await letters(true);
  await page.waitForLoadState("networkidle");
  assert.equal(
    requests.filter((url) => url.endsWith(".2bit")).length,
    sequenceRequests,
    "Resizing must reuse the loaded reference window",
  );
  await click("Negative");
  await page.getByText("450:550").first().waitFor({ state: "visible" });
  await page.waitForFunction((selector) => {
    if (document.querySelector('#dynseq [role="progressbar"]')) return false;
    const section = document.querySelector("#dynseq").getBoundingClientRect();
    const cells = [...document.querySelectorAll(selector)].map((path) =>
      path.parentElement.parentElement.querySelector("rect"),
    );
    return cells.some((cell) => {
      const r = cell.getBoundingClientRect();
      return r.left > section.left + 100 && r.right < section.right;
    });
  }, glyphSelector);
  const hover = await page.evaluate((selector) => {
    const section = document.querySelector("#dynseq").getBoundingClientRect();
    const cells = [...document.querySelectorAll(selector)].map((path) =>
      path.parentElement.parentElement.querySelector("rect"),
    );
    const cell = cells.find((c) => {
      const r = c.getBoundingClientRect();
      return r.left > section.left + 100 && r.right < section.right;
    });
    const rect = cell.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, glyphSelector);
  await page.mouse.move(Math.round(hover.x), Math.round(hover.y));
  await page.getByText("Score").first().waitFor({ state: "visible" });
  await page.getByText("-8.0000").first().waitFor({ state: "visible" });
  await click("Dense");
  await letters(false);
  await sameSignal();
  await click("Break reference");
  await sameSignal();
  assert.ok(!requests.includes("/broken.2bit"), "Dense display must not request reference");
  await click("Wide");
  await click("Full");
  await sameSignal();
  assert.ok(!requests.includes("/broken.2bit"), "Wide full display must not request reference");
  await page.locator('#dynseq [aria-label="Settings for Signal"]').click();
  await page.getByText("Y-axis range").first().waitFor({ state: "visible" });
  const snapshot = await page.locator("body").ariaSnapshot();
  assert.doesNotMatch(snapshot, /Minimum pixels per base|Letters below/);
  assert.match(snapshot, /Fill missing values with zero/);
  assert.match(snapshot, /Show clamp indicators/);
  assert.match(snapshot, /Scores BigWig URL/);
  console.log(
    "PASS: BigWig parity, sequence zoom, sparse glyph widths, thresholds, resize, title panning, negative scores, dense display, and reference independence",
  );
} finally {
  await browser?.close().catch(() => {});
  await server.close();
}
