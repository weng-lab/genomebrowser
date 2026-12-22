# firstPartyTrackModules

`firstPartyTrackModules` is a readonly tuple of [track modules](../01-trackModules/README.md). It contains Ruler, dynseq, BigBed, BigWig, BulkBed, CAVE, cCRE BigBed, Gene, MethylC, BAM, RepeatMasker, ClinGen, ClinVar, dbSNP, GWAS Catalog, DGV Structural Variation, UCSC assembly and repeat annotations, HGNC, Problematic Regions, gnomAD, and BigWig signal in that order.

```ts
import { createTrackStore } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";

const useTrackStore = createTrackStore({ modules: firstPartyTrackModules });
```

Importing the package root loads every module to construct `firstPartyTrackModules`. If your application supports only some types, import their individual track subpaths to load just those modules. The store rejects unregistered types. Use the same module list to generate a narrower collection schema.

The tuple contains module definitions, not track instances. Registration alone creates no visible tracks. Pass instances created by the modules in the store's `tracks` option.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
