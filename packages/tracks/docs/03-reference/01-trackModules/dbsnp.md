# dbSNP 155

The hg38 dbSNP 155 track set contains **All dbSNP (155)** and **Common dbSNP (155)**. Each child reads its own indexed BigBed file from UCSC’s download mirror and has independent visibility, display, and settings. Common dbSNP is UCSC’s dedicated subset based on 1000 Genomes Phase 3. Selecting a different frequency source changes the labels and filters for that child.

## Register the track set

Embedded hosts can use `createDbSnpTrackSet` to initialize a browser store with both tracks and the set.

```ts
import { createTrackStore } from "@weng-lab/genomebrowser";
import { createDbSnpTrackSet, dbSnpModule } from "@weng-lab/genomebrowser-tracks/dbsnp";

const useTrackStore = createTrackStore({
  modules: [dbSnpModule],
  ...createDbSnpTrackSet(),
});
```

`dbSnpModule` is included in the first-party registry. The factory uses the IDs `dbSnp155` and `dbSnp155Common`, defaults to Dense and Pack respectively, and accepts a display override for both children. The saved config includes the data URL, labels, filters, frequency source, and layout and density settings.

## Read the track

Dense draws one row, prioritizing red, green, blue, then black where variants overlap. Squish stacks compact unlabeled rows. Pack reserves space for labels next to variants. Full places each variant on its own row. A row limit reports how many visible variants it omits.

Insertions retain their zero-length interval and draw a boundary tick. UCSC’s shift field divides repetitive indels into a short ambiguous segment and a full-height right-aligned glyph. Multiple alleles remain in one feature. Color represents the greatest functional effect on a gene. The legend is in track settings. [UCSC dbSNP 155](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=dbSnp155Composite)

Select a variant for coordinates, alleles, properties, reported population frequencies, and links to NCBI dbSNP and the UCSC region. Changing the BigBed URL closes the selected variant details. Hosts can provide an `interaction.onClick` callback to handle selection. The BigBed payload supplies the available metadata. UCSC’s separate compressed details file indexes its uncompressed rows, which requires a compatible random-access reader for submission counts, ClinVar accessions, and publications.

## Limits and summaries

The reader validates the embedded BED4+13 schema and requests byte ranges. A detailed query defaults to 40,000 bp including overscan, and is limited to 4,000 overlapping records and 4 MiB of compressed data blocks. Wider or denser requests use a bounded indexed BigBed zoom level. The graph shows mean or peak mapping depth per summary bin and offers automatic or fixed scaling. With active filters, the track asks you to zoom in until individual variants fit within the limits.

The frequency selector follows UCSC’s 31 source columns. A positive minimum MAF excludes variants with missing data for the selected source. Minimum MAF defaults to zero, which includes variants with missing data. Class, consequence, and property selections are alternatives within each filter and are combined across filters. The reset action restores the child’s default dbSNP settings.
