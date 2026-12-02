import { swatchColors } from "../../../shared/ui/color";

/**
 * The color the `index`th new region or group takes: the color row's swatches in turn, from
 * blue, so its menu shows that color chosen.
 *
 * Kept apart from `regions.ts`, which imports `@weng-lab/genomebrowser`, because session
 * Route Handlers reach this through `regionGroups.ts` and cannot load that package's React
 * client components.
 */
export const colorInTurn = (index: number) => swatchColors[(index + 1) % swatchColors.length].color;
