import type { GenomicRegion } from "@weng-lab/genomebrowser";

type Interval = Pick<GenomicRegion, "chromosome" | "start" | "end">;

export function intersectsVisibleRegion(feature: Interval, visibleRegion: GenomicRegion) {
  return (
    feature.chromosome === visibleRegion.chromosome &&
    feature.end > visibleRegion.start &&
    feature.start < visibleRegion.end
  );
}

export function intersectsRegionIncludingInsertions(feature: Interval, region: GenomicRegion) {
  if (feature.start === feature.end) {
    // A zero-length insertion is anchored to a boundary, including either viewport edge.
    return (
      feature.chromosome === region.chromosome &&
      feature.start >= region.start &&
      feature.start <= region.end
    );
  }
  return intersectsVisibleRegion(feature, region);
}
