# Dynseq browser tests

Run `pnpm tracks test:e2e` with Playwright's Chromium installation available (`pnpm exec playwright install chromium`).
The runner starts an isolated Vite server and Playwright Chromium session and closes both afterward.
It does not use external data services.

The fixture page mounts the real dynseq and BigWig modules in separate `GenomeBrowser`
instances sharing a browser store. Controls drive the public store APIs. The server
serves the reader package's BigWig fixture and a generated 2bit over HTTP range requests.

Assertions cover identical signal SVG, zoom and responsive resize transitions, letter
central cutoff edits, buffered width transitions, reference reuse while resizing, sparse glyph widths, title drags in both directions, negative-score tooltips, dense display, shared
settings, and absence of reference requests in signal-only views. CI runs this in the web job after installing Chromium. Locally, run this check separately from `pnpm verify`.

## ClinGen reference view

From the repository root, start Vite for the same fixture browser:

```sh
pnpm tracks exec vite test/browser --host 127.0.0.1 --port 4175 --strictPort
```

Open [the ClinGen reference view](http://localhost:4175/?clingen). This view reads the four live,
public UCSC files. The region buttons select the hg38 overview, close-up, empty, or wide regions.
Open the ClinGen bracket actions to select a display mode, change visibility, or configure a
child. Click an annotation to inspect its fields and ClinGen links.

## ClinVar reference view

Open [ClinVar on hg38](http://localhost:4175/?clinvar) on the same Vite server.
Use the BRCA1 region buttons to compare interval packing, CNV consolidation,
coverage, and interpretation circles. Selecting a circle at the 1 kb view
requests the indexed submission records for that circle.
