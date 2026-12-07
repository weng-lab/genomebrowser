# Dynseq browser tests

Run `pnpm tracks test:e2e` with `agent-browser` and its Chromium installation available.
The runner starts an isolated Vite server and browser session and closes both afterward.
It does not use the playground or external data services.

The fixture page mounts the real dynseq and BigWig modules in separate `GenomeBrowser`
instances sharing a browser store. Controls drive the public store APIs. The server
serves the reader package's BigWig fixture and a generated 2bit over HTTP range requests.

Assertions cover identical signal SVG, zoom and responsive resize transitions, letter
central cutoff edits, buffered width transitions, reference reuse while resizing, sparse glyph widths, negative-score tooltips, dense display, shared
settings, and absence of reference requests in signal-only views. Run this check separately
from `pnpm verify`, which does not provision Chromium or the agent-browser CLI.

## ClinGen reference view

From the repository root, start Vite for the same fixture browser:

```sh
pnpm tracks exec vite test/browser --host 127.0.0.1 --port 4175 --strictPort
```

Open [the ClinGen reference view](http://localhost:4175/?clingen). This view reads the four live,
public UCSC files. The region buttons select the hg38 overview, close-up, empty, or wide regions.
Open the ClinGen bracket actions to select a display mode, change visibility, or configure a
child. Click an annotation to inspect its fields and ClinGen links.
