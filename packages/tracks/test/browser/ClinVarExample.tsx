import { useState } from "react";
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { clinVarModule, createClinVarTrackSet } from "../../src/clinvar";
import { rulerModule } from "../../src/ruler";

const regions = [
  { title: "BRCA1 10 kb", chromosome: "chr17", start: 43_049_999, end: 43_060_000 },
  { title: "BRCA1 1 kb", chromosome: "chr17", start: 43_049_999, end: 43_051_000 },
  { title: "BRCA1 100 kb", chromosome: "chr17", start: 42_999_999, end: 43_100_000 },
  { title: "Wide 14 Mb", chromosome: "chr17", start: 36_000_000, end: 50_000_000 },
] as const;

export function ClinVarExample() {
  const [stores] = useState(() => {
    const { tracks, trackSets } = createClinVarTrackSet();
    return {
      browserStore: createBrowserStore({ assembly: hg38, region: regions[0] }),
      trackStore: createTrackStore({
        modules: [rulerModule, clinVarModule],
        tracks: [
          rulerModule.create({ base: { id: "ruler", title: "Coordinates" }, config: {} }),
          ...tracks,
        ],
        pinnedTrackIds: ["ruler"],
        trackSets,
      }),
    };
  });

  return (
    <main>
      <h1>ClinVar on hg38</h1>
      <nav aria-label="Test regions">
        {regions.map((region) => (
          <button
            key={region.title}
            type="button"
            onClick={() => stores.browserStore.getState().setRegion(region)}
          >
            {region.title}
          </button>
        ))}
      </nav>
      <GenomeBrowser {...stores} />
    </main>
  );
}
