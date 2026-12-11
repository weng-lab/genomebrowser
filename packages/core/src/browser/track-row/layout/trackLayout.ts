import type { AnyTrackInstance } from "../../../modules/types";

export function getTrackWrapperHeight(track: AnyTrackInstance, titleSize: number) {
  return track.base.height + (track.base.title ? titleSize + 5 : 0);
}

export function getTrackTitleMargin(track: AnyTrackInstance, titleSize: number) {
  return track.base.title ? titleSize + 5 : 0;
}

export type TrackLayout = {
  id: string;
  index: number;
  y: number;
  wrapperHeight: number;
};

export const TRACK_SET_GUTTER_WIDTH = 16;
export const TRACK_SET_EMPTY_HEIGHT = 24;
export type TrackSetLayout = { id: string; y: number; height: number };

/** Expanded sets add no rows; an empty or collapsed set retains one gutter marker. */
export function createTrackStackLayouts(
  trackIds: readonly string[],
  wrapperHeights: readonly number[],
  trackSetIds: readonly (string | undefined)[],
  visible: readonly boolean[],
) {
  const trackLayouts: TrackLayout[] = [];
  const trackSetLayouts: TrackSetLayout[] = [];
  let activeSet: TrackSetLayout | undefined;
  let y = 0;
  const finishSet = () => {
    if (activeSet && activeSet.height === 0) {
      activeSet.height = TRACK_SET_EMPTY_HEIGHT;
      y += TRACK_SET_EMPTY_HEIGHT;
    }
  };

  trackIds.forEach((id, index) => {
    const trackSetId = trackSetIds[index];
    if (trackSetId !== activeSet?.id) {
      finishSet();
      activeSet = trackSetId ? { id: trackSetId, y, height: 0 } : undefined;
      if (activeSet) {
        trackSetLayouts.push(activeSet);
      }
    }
    if (!visible[index]) {
      return;
    }

    const wrapperHeight = wrapperHeights[index] ?? 0;
    trackLayouts.push({ id, index, y, wrapperHeight });
    y += wrapperHeight;
    if (activeSet) {
      activeSet.height += wrapperHeight;
    }
  });
  finishSet();
  return { trackLayouts, trackSetLayouts, totalHeight: Math.max(1, y) };
}
