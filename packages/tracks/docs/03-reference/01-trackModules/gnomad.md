# gnomAD

`gnomadModule` draws hg38 small variants, rare copy number variants, or transcript constraint. Choose one dataset per track. The web app offers the five tracks as a set under **Library → UCSC → gnomAD**.

```ts
import { gnomadDatasetUrls, gnomadModule } from "@weng-lab/genomebrowser-tracks/gnomad";

const dataset = "gnomadExomesVariantsV4_1";
const exomes = gnomadModule.create({
  base: { id: "gnomad-exomes", title: "gnomAD v4.1.1 Exomes", display: "squish" },
  config: { dataset, url: gnomadDatasetUrls[dataset] },
});
```

| Dataset                      | Layout  | Detail and settings                                                                  |
| ---------------------------- | ------- | ------------------------------------------------------------------------------------ |
| `gnomadExomesVariantsV4_1`   | BED9+22 | Small variants and their alleles, functional annotations, and population frequencies |
| `gnomadGenomesVariantsV4_1`  | BED9+22 | The same fields as Exomes, with independent data and settings                        |
| `gnomadCopyNumberVariants`   | BED9+12 | Deletion or duplication intervals and all-sample, XX, and XY site frequencies        |
| `pliByTranscriptV4_1_1`      | BED12+9 | Transcript blocks, synonymous and loss-of-function metrics, LOEUF, and pLI           |
| `missenseByTranscriptV4_1_1` | BED12+8 | Transcript blocks, synonymous and missense metrics, and a signed missense Z-score    |

The reader validates the ordered embedded AutoSQL column names and BED field counts. The two small-variant files use the ninth BED field named `reserved`. The remaining files name it `itemRgb`. Source RGB determines colors unless `colorMode` is `track`. The original VCF position `_startPos` is 1-based and goes into gnomAD links. Positions in the reader and renderer remain 0-based. Detail offsets are kept as decimal strings to preserve 64-bit precision. Unavailable numeric fields are omitted, including the LoF filter placeholder when the source reports LOEUF as NA. Constraint summaries are read from the source's formatted text. A transcript with invalid BED12 exon blocks is skipped so valid transcripts in the same region still render.

Dense puts features on one row. Squish packs compact rows. Pack adds labels where there is room, and Full uses one labeled row per feature. Transcript tracks share the gene glyph's exon blocks, coding spans, and strand indicators. Pack, Squish, and Full use a configurable row limit and report omitted records. Outside detail limits, default settings allow indexed density summaries. The plot identifies unfiltered density when the default filters apply to individual features. Custom filters that restrict the data ask users to zoom in because the index summarizes all source records. Reads are limited to regional byte ranges and use the track's existing cache and cancellation signal.

Small variants default to passing pLoF, missense, and synonymous variants with the gnomAD display name as the label. Settings include annotation, quality flags, consequence, minimum allele frequency as a fraction, and optional rsID labels. CNVs filter by DEL or DUP, with optional site-frequency and sample-count ranges in the app. Constraint tracks expose the applicable LOEUF, pLI, or missense Z-score ranges and the transcript ID and gene symbol labels. The Library starts LoF with the UCSC pLI range of 0–1 and Missense with the UCSC Z-score range of −20–11. Equal minimum and maximum values match an exact metric. Clear a range to include missing values. LOEUF ranges are available in addition to UCSC's v4.1.1 pLI control.

Hover for a summary. Select a feature for its available BigBed fields and links in the host's detail panel, or in an embedded browser's dialog. This implementation reads population and ancestry-group values embedded in the BigBed. UCSC's external compressed tables supply additional population and VEP details.

The module exports `GnomadCreateInput`, `GnomadConfig`, `GnomadDataset`, `GnomadDisplay`, and `GnomadItem`. See [UCSC's variant and CNV configuration](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/makeDb/trackDb/human/hg38/gnomad.ra) and [UCSC's constraint configuration](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/makeDb/trackDb/human/hg38/gnomad.constraint.ra).
