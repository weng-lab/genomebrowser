# ClinVar

`createClinVarTrackSet()` creates three hg38 children under one ClinVar track set. SNVs and CNVs start in Pack, and Interpretations starts in Full. Use the bracket settings to show or hide children. Track transfer is locked initially so each child stays with the set. The module is also in `firstPartyTrackModules` for restoring saved tracks.

```tsx
import { createTrackStore } from "@weng-lab/genomebrowser";
import { clinVarModule, createClinVarTrackSet } from "@weng-lab/genomebrowser-tracks/clinvar";

const useTrackStore = createTrackStore({
  modules: [clinVarModule],
  ...createClinVarTrackSet(),
});
```

Mount the track store with an hg38 browser store. Select a feature for details: a dialog shows them, or the host's element does while `GenomeBrowser` is given [`featureDetails`](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/01-browserSetup/GenomeBrowser.md#feature-details). An interpretation circle's details load its submissions there too. Supply an `interaction.onClick` handler on the instance to handle the selection in the host instead.

## Sources

| Track                   | BigBed                                                                                             | Data                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| ClinVar SNVs            | [clinvarMain.bb](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinvar/clinvarMain.bb)             | BED12+38. Short variants from 0 to 49 bp                                                                               |
| ClinVar CNVs            | [clinvarCnv.bb](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinvar/clinvarCnv.bb)               | BED12+38. Variants of 50 bp or more                                                                                    |
| ClinVar Interpretations | [clinvarSubLolly.bb](https://hgdownload.soe.ucsc.edu/gbdb/hg38/clinvarSubLolly/clinvarSubLolly.bb) | BED9+5. BED score encodes classification, column 10 controls radius, and `subIds` lists submission accessions          |
| Submission details      | [clinvarSub.bb](https://hgdownload.soe.ucsc.edu/gbdb/hg38/clinvarSubLolly/clinvarSub.bb)           | BED9+17. Indexed lookup after a circle is selected, matched by exact coordinates, score, variant ID, and SCV accession |

The reader validates ordered AutoSQL fields and uses HTTP byte ranges. Variant colors come from `itemRgb`. SNVs use `_label` and CNVs use the BED name. The source's `_mouseOver` displays as text, and details include the source review stars. [UCSC ClinVar track settings](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=clinvar) · [UCSC trackDb](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/makeDb/trackDb/human/clinvar.ra)

## Track settings

- **SNVs and CNVs** support clinical significance, allele origin, variant type, length bounds, labels in Pack and Full, row height, and source URL. SNVs also support molecular consequence and match any selected consequence on a variant. CNV **Merge spanning variants** defaults on and consolidates intervals extending strictly beyond both viewport edges in Squish, Pack, and Full. Select the merged row to inspect each original record.
- **Interpretations** supports classification filtering and a Full height of 11–512 px (128 by default). Browser-specific controls set the minimum submission count, circle scale, and category label visibility. Dense uses colored ticks. Pack and Squish shorten the plot as in UCSC.
- **Reset annotation settings** resets filters and drawing controls on that child. The host can restore these settings from the track store's saved data.

UCSC's CNV menu uses `UC` for uncertain significance. UCSC's current CNV BigBed also contains `VUS`, which matches that menu option. The standard BED score filter is disabled for SNVs and CNVs. UCSC's current settings expose neither a phenotype filter nor a review-star filter.

## Rendering and wide views

SNVs and CNVs draw BED blocks and thick ranges with a minimum width of one logical SVG unit. Zero-length insertions have a point anchor, including at a viewport edge. Pack and Full place labels beside visible features when space permits. This browser clips to its SVG viewport and uses its own row layout. UCSC can draw labels in a left margin, while the merged CNV label here appears inside the plot.

SNVs switch to a coverage graph above UCSC's 10 Mb window threshold. Detail modes also switch to mean overlap depth above 1,000 visible annotations, and Dense switches above 5,000. UCSC can also reduce detail according to track height. The graph uses interval coverage when the filtered records are available and an indexed BigBed summary when the primary query exceeds its record or byte budget. Each bin shows mean overlap depth across its full genomic span, including bases without variants. The graph uses a 64 px track and scales to the largest visible pixel mean. When filters are active and only an indexed summary is available, the track asks the user to zoom in. Zooming in restores individual annotations. [UCSC BigBed settings](https://genome.ucsc.edu/goldenpath/help/trackDb/trackDbDoc.html#maxItems)

Interpretation circles use the UCSC base-center anchor, fixed categories from P at the top to OTH at the bottom, and no stems. With the default scale, radius is the integer part of `lollySize × plot height / 100`. UCSC's `lollyMaxSize 10` supplies a fallback radius and minimum padding when the size field is present. Like UCSC, crowded views above 5,000 circles disable individual hit targets. A bounded BigBed read asks for a narrower view when it exceeds its budget. [UCSC bigLolly implementation](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/hgTracks/lollyTrack.c)

The optional [protein-truncating decorations](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinvar/clinvarMainDecor.bb) are a BED12+5 file keyed by interval and item name. UCSC hides them by default. This module uses the undecorated SNV display.
