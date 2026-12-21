# HGNC

`hgncModule` shows hg38 human gene nomenclature from the [UCSC HGNC track](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=hgnc). The default display is Pack with gene symbols and the source's colors.

```ts
import { hgncModule } from "@weng-lab/genomebrowser-tracks/hgnc";

const hgnc = hgncModule.create({
  base: { id: "hgnc", title: "HGNC" },
  config: { url: "https://hgdownload.soe.ucsc.edu/gbdb/hg38/hgnc/hgnc.bb" },
});
```

| Config                 | Behavior                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `url`                  | hg38 BigBed with the UCSC `hgncBig62` AutoSQL layout and byte-range support.                                         |
| `labels`               | Selects gene symbol, gene name, HGNC identifier, UniProt, Ensembl, UCSC, and RefSeq labels. Default is `["symbol"]`. |
| `locusTypes`           | Omit or supply every locus type to include them all. An empty list shows no features.                                |
| `colorMode`            | `source` uses the file's RGB values. `track` uses the configured track color.                                        |
| `densityGraph`         | Displays density instead of intervals. Defaults to false.                                                            |
| `rowHeight`, `maxRows` | Controls row sizing and caps packed and Full rows. Defaults to 14 and 100.                                           |

The file is BED9+53. `chrom`, `chromStart`, and `chromEnd` locate each feature, `strand` controls directional arrows, and `reserved` stores the source color. `name` is the HGNC ID. `symbol` and `geneName` supply nomenclature. The locus filter uses UCSC's `locus_type` values, including `gene with protein product`. `alias_symbol`, `alias_name`, `prev_symbol`, `prev_name`, and the external ID fields supply details. Multi-valued fields are pipe-delimited.

Dense shares one row, Squish stacks compact rows, Pack places features and labels into shared rows, and Full gives each visible feature its own row. The feature is a colored genomic interval with strand arrows where space permits. Pack and Full place labels outside the interval when possible and inside long intervals that span the view. When a combined label does not fit, the renderer tries the gene symbol if it was selected. Select a feature for its nomenclature and external database links in the host's details panel or the embedded dialog.

Labels, filters, and color update the loaded annotations. The density setting summarizes loaded intervals, including selected locus types. Wide views use indexed coverage when available. Since the index summarizes all locus types, a wide view with a filter prompts you to zoom in. Search through the BigBed's HGNC ID index and UCSC's separate alias search index is not available in this track.
