import { useState } from "react";
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { clinGenModule, createClinGenTrackSet } from "../../src/clingen";
import { rulerModule } from "../../src/ruler";

const regions = [
  { title: "BRCA1 overview", chromosome: "chr17", start: 42_999_999, end: 43_100_000 },
  { title: "BRCA1 detail", chromosome: "chr17", start: 43_049_999, end: 43_051_000 },
  { title: "Empty interval", chromosome: "chr17", start: 0, end: 1_000 },
  { title: "Wide interval", chromosome: "chr17", start: 41_000_000, end: 46_000_000 },
] as const;

export function ClinGenExample() {
  const [stores] = useState(() => {
    const { tracks, trackSets } = createClinGenTrackSet();
    return {
      browserStore: createBrowserStore({ assembly: hg38, region: regions[0] }),
      trackStore: createTrackStore({
        modules: [rulerModule, clinGenModule],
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
      <h1>ClinGen on hg38</h1>
      <nav aria-label="Test regions">
        {regions.map((region) => (
          <button
            type="button"
            key={region.title}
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
