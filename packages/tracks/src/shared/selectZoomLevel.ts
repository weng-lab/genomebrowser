// Target two samples per pixel, preferring the coarsest level that still fits.
export function selectZoomLevel(
  zoomLevels: readonly number[],
  regionWidth: number,
  viewportWidth: number,
): number | undefined {
  const targetReduction = regionWidth / Math.max(1, viewportWidth) / 2;
  let selected: number | undefined;
  for (const zoomLevel of zoomLevels) {
    if (zoomLevel <= targetReduction && (selected === undefined || zoomLevel > selected)) {
      selected = zoomLevel;
    }
  }
  return selected;
}
