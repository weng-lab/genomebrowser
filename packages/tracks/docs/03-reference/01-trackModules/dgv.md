# DGV Structural Variation

`dgvModule` draws hg38 structural variants from the Database of Genomic Variants. Choose `dgvMerged` for regions assembled from reported variants, `dgvSupporting` for sample-level reports, or `dgvGold` for curated variants with confidence intervals. [UCSC DGV track](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=dgvPlus)

```ts
import { dgvModule } from "@weng-lab/genomebrowser-tracks/dgv";

const dgvTrack = dgvModule.create({
  base: { id: "dgvGold", title: "DGV Gold Standard Variants", display: "pack" },
  config: {
    dataset: "dgvGold",
    url: "https://hgdownload.soe.ucsc.edu/gbdb/hg38/dgv/dgvGold.bb",
  },
});
```

The Merged and Supporting sources use UCSC's BED9+14 schema. Gold uses BED12+17, including blocks for the high-confidence region and the possible endpoints. The reader checks the ordered AutoSQL columns for the selected dataset.

Dense shares a single row. Squish packs compact rows. Pack packs rows and labels visible variants. Full puts each variant on a separate labeled row. When a region exceeds the detail limits, the unfiltered track uses indexed BigBed coverage where available. Density uses the track color and a fixed scale while panning within the fetched region. A filtered view asks you to zoom in since the index summarizes all variant types.

| Config          | Behavior                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------- |
| `dataset`       | Selects `dgvMerged`, `dgvSupporting`, or `dgvGold`.                                         |
| `url`           | BigBed URL matching the dataset and supporting byte ranges.                                 |
| `rowHeight`     | Logical units per row. Defaults to 14.                                                      |
| `maxRows`       | Limits Pack, Squish, and Full to at most this many rows. Defaults to 100.                   |
| `colorMode`     | `variant` uses UCSC's colors. `track` uses the configured track color.                      |
| `variantFilter` | Shows `all` variants by default. Can show `gain`, `loss`, `inversion`, `mixed`, or `other`. |

Hover a variant for its ID, type, coordinates, and size. Select it for studies, supporting evidence, population information, and sample statistics when supplied by the source. Details appear in the host's feature details panel when provided, or in a dialog in embedded browsers without a panel. The package also exports `DgvCreateInput`, `DgvConfig`, `DgvDisplay`, and `DgvVariant`.
