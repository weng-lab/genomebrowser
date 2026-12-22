import type { AnyTrackModule } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { rowCountFromTrackHeight } from "@weng-lab/genomebrowser-tracks/shared";

const modules = new Map(
  firstPartyTrackModules.map((module) => [module.type as string, module as AnyTrackModule]),
);

/** The module that draws a track type, or undefined for a type the app doesn't have. */
export const trackModule = (type: string) => modules.get(type);

function knownModule(type: string) {
  const module = trackModule(type);
  if (!module) throw new Error(`The app has no "${type}" tracks`);
  return module;
}

const baseDefaults = (type: string) => knownModule(type).createInputSchema.shape.base.shape;

/** The display a type's tracks start with. */
export const defaultDisplay = (type: string): string => baseDefaults(type).display.parse(undefined);

/** The displays a type's tracks can show, its default first. */
export function typeDisplays(type: string): readonly string[] {
  const fallback = defaultDisplay(type);
  return [fallback, ...knownModule(type).displays.filter((display) => display !== fallback)];
}

/** The color a type's tracks start with, as `#rrggbb`. */
export const defaultColor = (type: string): string => baseDefaults(type).color.parse(undefined);

/** Whether a type's tracks can have a color. */
export const acceptsColor = (type: string, color: string) =>
  baseDefaults(type).color.safeParse(color).success;

/** Whether a type's tracks have a setting, by its name in their `config`. */
export function hasSetting(type: string, name: string): boolean {
  const config = knownModule(type).createInputSchema.shape.config as unknown as { shape: object };
  return Object.hasOwn(config.shape, name);
}

// The types whose tracks are as tall as what they draw: their settings give the height of a row,
// or for BAM of its sections, and none of the track.
const selfSized = new Set([
  "bam",
  "clingen",
  "clinvar",
  "dbsnp",
  "dgv",
  "gnomad",
  "gwas",
  "hgnc",
  "problematic-regions",
  "ucsc-annotations",
]);

/** Whether a type's tracks take a height, as their settings do. */
export const takesHeight = (type: string) => !selfSized.has(type);

/** The height a type's tracks start with, in pixels. */
export const defaultHeight = (type: string): number => baseDefaults(type).height.parse(undefined);

/**
 * The rows a type lays its features out in at its default height, for a type whose rows grow with
 * its height, as BigBed's do; undefined for one whose height is its own.
 */
export function defaultRows(type: string): number | undefined {
  const config = knownModule(type).createInputSchema.shape.config as unknown as {
    shape: { rowHeight?: { parse: (value: unknown) => number } };
  };
  const rowHeight = config.shape.rowHeight?.parse(undefined);
  return rowHeight === undefined
    ? undefined
    : rowCountFromTrackHeight(defaultHeight(type), rowHeight);
}

/** The least height a track's settings take, in pixels, for a type without rows. */
export const minimumHeight = 20;

/** The least height a type's new tracks can have, in pixels, or undefined when they take none. */
export function leastHeight(type: string): number | undefined {
  if (!takesHeight(type)) return undefined;
  // A pixel per row, for a type whose rows grow with its height.
  return defaultRows(type) ?? minimumHeight;
}
