# GWAS Catalog

`gwasModule` reads NHGRI-EBI GWAS Catalog associations from the UCSC hg38 `gwasCatalog` table converted to BigBed. It retains separate associations when multiple studies or traits name the same SNP.

```ts
import { gwasModule } from "@weng-lab/genomebrowser-tracks/gwas";

const gwasTrack = gwasModule.create({
  base: { id: "gwas", title: "GWAS Catalog", display: "pack" },
  config: { url: "https://example.test/gwasCatalog.hg38.bb" },
});
```

Use an hg38 assembly and a BigBed with BED4+18 and the UCSC GWAS Catalog field names in its AutoSQL. `checkGwasFiles({ url }, { signal })` checks the layout and returns the URL for configuration.

| Config      | Behavior                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| `url`       | HTTP(S) BigBed URL supporting byte ranges.                                                              |
| `rowHeight` | Detailed row height, in logical units. Defaults to 14.                                                  |
| `maxRows`   | Limits the rows drawn in Pack, Squish, and Full. Accepts integers from 1 to 10,000 and defaults to 100. |

- **Pack** fits association marks and rsID labels for visible associations into shared rows.
- **Full** uses one row per association and includes the trait in the label when it fits.
- **Squish** packs compact rows with glyphs and no labels.
- **Dense** draws the marks in one row. Large or record-heavy views use indexed association density where it is available.

Hover a mark to see the reported trait, p-value, and risk allele. Select it to see the study, cohorts, effect size, and links to GWAS Catalog and PubMed where available, in the host's [feature details](README.md#feature-details) container or the track's own dialog. Track interaction callbacks receive a typed `GwasAssociation` with its genomic interval and source columns.

The export also provides `GwasCreateInput`, `GwasConfig`, and `GwasDisplay`. [UCSC GWAS Catalog track](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=gwasCatalog)
