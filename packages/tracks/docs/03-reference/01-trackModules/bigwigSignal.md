# BigWig signal

`bigWigSignalModule` draws one or more indexed BigWig signals in the same plot. It powers the hg38 Conservation and Layered ENCODE4 H3K27ac entries in the web app's UCSC Library.

```ts
import { bigWigSignalModule } from "@weng-lab/genomebrowser-tracks/bigwig-signal";

const score = bigWigSignalModule.create({
  base: { id: "conservation-score", title: "Conservation score", color: "#3c3c8c" },
  config: {
    assembly: "hg38",
    defaultRange: { min: -0.5, max: 4 },
    negativeColor: "#8c3c3c",
    sources: [{ id: "score", label: "phyloP score", url: "YOUR_URL_HERE", color: "#3c3c8c" }],
  },
});
```

A `SignalSource` has a stable ID, label, BigWig URL, color, optional biosample category, and optional default selection. Array order controls drawing and presentation. Set `selectedSources` to source IDs to override the defaults. An empty array clears the selection. The web app exposes each available organ and biosample combination independently and shows its source color in settings.

Full mode draws a shared Y-axis. Dense mode draws a compact plot inside the configured track height. A single signal uses the track color, with a second color for negative scores when configured. Multiple signals use their source colors and multiply overlapping marks, following UCSC's transparent overlay. Each source uses the same genomic bins and Y-axis. The renderer keeps signals separate and leaves gaps in uncovered bins.

The Library opens phyloP with UCSC's −0.5 to 4 view and phastCons with a 0 to 1 view. The H3K27ac overlay starts at automatic scaling and selects the Tissue and Primary Cell series for Blood, Brain, Kidney, Liver, and Muscle. The Library includes all 55 UCSC organ and category combinations. See the [conservation configuration](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/makeDb/trackDb/human/hg38/trackDb.100way.ra) and [ENCODE4 configuration](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/makeDb/trackDb/human/hg38/wgEncodeReg4.ra).

Settings include bar or point marks, mean, minimum, maximum, or min–max windows, optional smoothing and a horizontal reference line, and independent Y-axis bounds. Automatic scaling includes zero and uses the visible region. The plot clips to the configured limits, and the tooltip reports the source or bin value before clipping or smoothing. It shows missing values explicitly and lists up to 12 series at a time.

Fetches use BigWig range queries and zoom levels. Summary means are weighted by estimated covered bases when a summary crosses a plot-bin boundary. The track reads at most four sources at once and remembers successful reads for the current render region and resolution. Individual failures leave the other series visible and identify the affected source.

The track supports UCSC's transparent overlay in the existing SVG browser. It offers a mean window by default, uses the browser's own dense mode and controls, and omits the UCSC alignment view, stacked and arithmetic overlays, and whisker plots.
