import { memo } from "react";
import type { FeatureEvents } from "../../shared/featureEvents";
import type { GeneInteractionTarget } from "../interactions";
import type { PreparedGeneGlyph } from "./glyph/preparation";

/** Invisible rects over each intron and exon part, so hovering a part reports that part. */
export const GenePartHitTargets = memo(function GenePartHitTargets({
  prepared,
  x,
  width,
  rowTop,
  rowHeight,
  events,
}: {
  prepared: PreparedGeneGlyph;
  x: (position: number) => number;
  width: number;
  rowTop: number;
  rowHeight: number;
  events: FeatureEvents<GeneInteractionTarget>;
}) {
  return [...prepared.geometry.introns, ...prepared.geometry.exonParts].map((part) => {
    const start = Math.max(0, x(part.start));
    const end = Math.min(width, x(part.end));
    if (end <= 0 || start >= width || end <= start) {
      return null;
    }
    const target = prepared.targets.get(part.id);
    if (!target) {
      return null;
    }
    return (
      <rect
        key={part.id}
        data-gene-part-hit-target=""
        data-gene-part-id={part.id}
        x={start}
        y={rowTop}
        width={Math.max(1, end - start)}
        height={rowHeight}
        fill="transparent"
        pointerEvents="all"
        {...events(target)}
      />
    );
  });
});
