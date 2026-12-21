# Problematic Regions

In the web app, open **Add tracks → Library → UCSC → Problematic Regions**. Add both hg38 tracks together to create the set. ENCODE Blacklist V2 flags regions with unusual sequencing signal or low mappability. GRC Exclusions flags problematic reference sequence. Both tracks are informational annotations. [UCSC Problematic Regions](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=problematic)

| Dataset         | BigBed source                                                                                | Labels                                                       |
| --------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `encBlacklist`  | [ENCODE Blacklist V2](https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/encBlacklist.bb) | High Signal Region and Low Mappability                       |
| `grcExclusions` | [GRC Exclusions](https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/grcExclusions.bb)     | Exclusion names from the source, such as `false_duplication` |

Each file uses BED4 with fields `chrom`, `chromStart`, `chromEnd`, and `name`. The reader validates the field count and ordered `AutoSQL` field names. Both tracks use black by default. Pack and Full include labels where they fit. Squish uses compact rows, and Dense puts the intervals in one row. Hover or select an interval for its coordinates and length. The details link to the source and UCSC documentation. Coordinates are displayed as 1-based inclusive.

The GRC source includes contamination annotations on alternate and unplaced contigs, outside the built-in hg38 chromosome list.

Each track has its own color, display mode, row height, and row limit. **Restore display defaults** resets these to Pack, black, 14, and 100, respectively. Visibility is controlled from the set's settings.

## Embedding

`problematicRegionsModule` is included in the first-party registry. Supply the matching dataset and BigBed URL when creating a track.

```ts
import { problematicRegionsModule } from "@weng-lab/genomebrowser-tracks/problematic-regions";

const track = problematicRegionsModule.create({
  base: { id: "encBlacklist", title: "ENCODE Blacklist V2", display: "pack" },
  config: {
    dataset: "encBlacklist",
    url: "https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/encBlacklist.bb",
  },
});
```

The module requests indexed BigBed ranges, including at chromosome scale. When a detail read exceeds the shared byte or record limits, the module shows indexed density when available. A host can supply a feature details panel, or the track opens details in a dialog.
