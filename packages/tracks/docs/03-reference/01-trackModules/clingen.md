# ClinGen

ClinGen groups four UCSC hg38 clinical curation tracks in one browser track set. The children have independent visibility, display modes, and settings. The parent uses the browser's usual bracket, visibility, settings, and ordering controls. Track transfers are locked initially so the four children stay together. The track-set settings can unlock transfers.

## Configure a browser

Import `createClinGenTrackSet` and `clinGenModule` from `@weng-lab/genomebrowser-tracks/clingen`. Pass the returned tracks and membership to `createTrackStore` together.

```tsx
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { clinGenModule, createClinGenTrackSet } from "@weng-lab/genomebrowser-tracks/clingen";

const browserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr17", start: 42_999_999, end: 43_100_000 },
});
const trackStore = createTrackStore({
  modules: [clinGenModule],
  ...createClinGenTrackSet(),
});

<GenomeBrowser browserStore={browserStore} trackStore={trackStore} />;
```

The example opens the displayed interval `chr17:43,000,000-43,100,000`. The factory initializes dense mode, or accepts `"pack"` or `"full"` for all four children. The root `firstPartyTrackModules` also includes `clinGenModule` so a host can restore serialized ClinGen tracks with its existing track-set membership and hidden-track state.

## Data and display

| Child ID             | UCSC hg38 source                                                                                     | Layout  | Annotation fields                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `clinGenHaplo`       | [Haploinsufficiency](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinGen/clinGenHaplo.bb)          | BED9+17 | Dosage score, evidence, gene or region ID, evaluation date, and references                  |
| `clinGenTriplo`      | [Triplosensitivity](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinGen/clinGenTriplo.bb)          | BED9+17 | Triplosensitivity score and evidence, identifiers, and references                           |
| `clinGenGeneDisease` | [Gene-Disease Validity](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinGen/clinGenGeneDisease.bb) | BED9+9  | Gene, disease, evidence classification, inheritance, curation date, and assertion accession |
| `clinGenCspec`       | [VCEP Specifications](https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinGen/clinGenCspec.bb)         | BED9+3  | Disease, expert panel, and specification status                                             |

The reader checks each file's embedded AutoSQL column order and uses the indexed BigBed byte ranges. Colors come from each annotation's BED9 RGB value. At BRCA1 in the reference view, the source records are red, gray, purple, and black. Other loci retain their own source colors. [UCSC ClinGen display conventions](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=clinGenComp)

Dense mode draws features in a single compact row per child. Pack reserves space for labels on visible features and places intersecting features on separate rows. Full gives each visible feature its own row and reports how many annotations exceed the row limit. In a child track’s settings, use **Full display → Maximum rows** to set a limit from 1 to 10,000. It defaults to 100 and applies only in Full mode.

Select an annotation to view its source-specific details and any available ClinGen references, in the host's [feature details](README.md#feature-details) container or the track's own dialog. If the host sets an `interaction.onClick` callback on the track, selection calls that handler instead.

`ClinGenConfig` contains the dataset ID, its BigBed `url`, `rowHeight`, and `maxRows`. `ClinGenItem` is a typed union keyed by `dataset`, so tooltip and interaction callbacks can access the fields of the selected child.
