# Track browser tests

Run these journeys for interactions that depend on real layout, pointer events or multiple tracks sharing a view. Playwright builds the fixture page once with Vite and serves it on a free local port. Each test gets a fresh Chromium page with the real `GenomeBrowser`, first-party track modules and genomic readers. The suite runs independently of Next.js, PostgreSQL, Redis and authentication.

From the repository root, install Chromium once and run the suite or a single file.

```sh
pnpm exec playwright install chromium
pnpm tracks test:e2e
pnpm tracks test:e2e signal
```

CI runs these tests in the web job. Locally they run separately from `pnpm verify`. On failure, inspect `packages/tracks/test-results/` or the CI artifact `track-test-results`. Open a trace with `pnpm exec playwright show-trace <path-to-trace.zip>`.

## Add a journey

1. Use a nearby `*.e2e.ts` file or add one here. Import `test`, `expect`, `mount`, `region` and `file` from [host.ts](host.ts). Pass the same `type`, `base` and `config` the track accepts. The default plot spans 1,000 pixels on a synthetic 12,000-base chr1.
2. Use a local file from [the Vite fixture map](vite.config.ts). For new data, add a small indexed [fixture](../fixtures/) and serve it there. External requests fail the test. For a built-in dataset URL, intercept that specific URL and forward its ranges to a local file as [CAVE does](signal.e2e.ts).
3. Drive the user interaction and assert the result. Use the returned handle for actions the embedding application owns, such as `moveTo` for a region change or `listen` to capture host callbacks. Wait for the outcome. Use `holdRequest` to control the order of overlapping reads.

[Peak selection and tag ordering](features.e2e.ts) show how to check a feature in the details panel and drag a real handle. [Shared letter zoom](sequence.e2e.ts) shows how to mount several tracks together. Keep pure calculations and large input matrices in Vitest.

## Manual previews

Start the fixture browser from the repository root.

```sh
pnpm tracks exec vite test/browser --host 127.0.0.1 --port 4175 --strictPort
```

The [default view](http://127.0.0.1:4175/) shows the ruler, Dynseq and BigWig on local data. The optional ClinGen and ClinVar examples below use live data.

### ClinGen reference view

Open [the ClinGen reference view](http://127.0.0.1:4175/?clingen). This view reads the four live,
public UCSC files. The region buttons select the hg38 overview, close-up, empty, or wide regions.
Open the ClinGen bracket actions to select a display mode, change visibility, or configure a
child. Click an annotation to inspect its fields and ClinGen links.

### ClinVar reference view

Open [ClinVar on hg38](http://127.0.0.1:4175/?clinvar) on the same Vite server.
Use the BRCA1 region buttons to compare interval packing, CNV consolidation,
coverage, and interpretation circles. Selecting a circle at the 1 kb view
requests the indexed submission records for that circle.
