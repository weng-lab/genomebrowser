import { useMemo } from "react";
import type { GenomicRegion } from "../../genome/region";
import { TrackRow } from "./TrackRow";
import type { TrackLayout } from "./layout/trackLayout";
import { TrackStackContext } from "./trackStackContext";
import type { TrackStackContextValue } from "./trackStackContext";

export function TrackStack({
  trackLayouts,
  visibleRegion,
  marginWidth,
  gutterWidth,
  trackWidth,
  titleSize,
  registerContentGroup,
  panDrag,
}: TrackStackContextValue & {
  trackLayouts: TrackLayout[];
  visibleRegion: GenomicRegion;
}) {
  const stack = useMemo(
    () => ({ marginWidth, gutterWidth, trackWidth, titleSize, registerContentGroup, panDrag }),
    [marginWidth, gutterWidth, trackWidth, titleSize, registerContentGroup, panDrag],
  );
  return (
    <TrackStackContext.Provider value={stack}>
      {trackLayouts.map((layout) => (
        <TrackRow key={layout.id} layout={layout} visibleRegion={visibleRegion} />
      ))}
    </TrackStackContext.Provider>
  );
}
