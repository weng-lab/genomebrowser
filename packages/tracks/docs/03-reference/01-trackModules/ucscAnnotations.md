# UCSC assembly and repeat annotations

`ucscAnnotationModule` renders typed BigBeds for Simple Repeats, Gaps, and Segmental Duplications. It reads the dataset in the current browser assembly's coordinates.

```ts
import { ucscAnnotationModule } from "@weng-lab/genomebrowser-tracks/ucsc-annotations";

const gaps = ucscAnnotationModule.create({
  base: { id: "gaps", title: "Gaps" },
  config: { dataset: "gap", url: "https://example.test/gap.hg38.bb" },
});
```

| Config      | Behavior                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `dataset`   | `simpleRepeat` (BED4+12), `gap` (BED3+5), or `genomicSuperDups` (BED6+23). Include the matching field names in AutoSQL. |
| `url`       | HTTP(S) BigBed URL supporting byte ranges. Use a file for the current browser assembly.                                 |
| `rowHeight` | Detailed row height in logical units. Defaults to 14.                                                                   |
| `maxRows`   | Maximum labeled or packed rows, from 1 to 250. Defaults to 100.                                                         |

Dense draws intervals in one row. Squish packs compact rows without labels, Pack fits visible labels into shared rows, and Full gives each annotation its own row. Labels are omitted at small row heights. When the fetched region exceeds 5 Mb or the detail read reaches its record or byte limit, the track uses indexed BigBed density summaries. If the file has no summary levels, the track asks you to zoom in. Hover for a summary or select an interval for its full details. Selection opens the host's feature details panel when provided, or a dialog when embedded without a panel. Gaps with a bridge have a line through the middle, and duplication colors convey sequence identity and failed overlap checks.

Use files prepared with the same schemas and matching chromosome names to reuse the renderer on a different assembly. `UcscAnnotation` exposes the typed source fields of the selected dataset. The subpath also exports `UcscAnnotationConfig`, `UcscAnnotationDataset`, `UcscAnnotationCreateInput`, and `UcscAnnotationDisplay`.
