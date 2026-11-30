import {
  normalizeRegion,
  parseDisplayRegion,
  type AssemblyDefinition,
  type BrowserHighlightMutationResult,
  type BrowserStoreInstance,
  type GenomicRegion,
  type Highlight,
  type MutationFailure,
} from "@weng-lab/genomebrowser";
import { hexColorMessage, isHexColor, swatchColors } from "../../../shared/ui/color";

/**
 * Saved regions are the browser's highlights. A region keeps its highlight's ID for life and
 * shows the highlight's name, or its ID when it has none. Hiding the highlight keeps the
 * region and its style. They save with the session.
 */

/**
 * The color the `index`th new region or group takes: the color row's swatches in turn, from
 * blue, so its menu shows that color chosen.
 */
export const colorInTurn = (index: number) => swatchColors[(index + 1) % swatchColors.length].color;

/**
 * The name a new region takes when it is not given one: “Region” and the number after the
 * highest one taken, so it never repeats a name in that form.
 */
export function nextRegionName(highlights: readonly Highlight[]) {
  const taken = highlights.map((highlight) => /^Region (\d+)$/.exec(regionName(highlight)));
  return `Region ${Math.max(0, ...taken.map((match) => (match ? Number(match[1]) : 0))) + 1}`;
}

/**
 * Saves `region` as a new region named `name`, or `nextRegionName` when it is blank, with the
 * next color in turn, so its menu shows that color chosen.
 */
export function saveRegion(browserStore: BrowserStoreInstance, region: GenomicRegion, name = "") {
  const { highlights, addHighlight } = browserStore.getState();
  addHighlight({
    id: crypto.randomUUID(),
    name: name.trim() || nextRegionName(highlights),
    region,
    color: colorInTurn(highlights.length),
    type: "filled",
  });
}

/** The name a region shows. */
export const regionName = (highlight: Highlight) => highlight.name ?? highlight.id;

/**
 * Changes the regions with IDs in `ids` in one validated update, keeping their order. IDs
 * without a region are skipped.
 */
function updateRegions(
  browserStore: BrowserStoreInstance,
  ids: readonly string[],
  change: (highlight: Highlight) => Highlight,
): BrowserHighlightMutationResult {
  const { highlights, updateHighlights } = browserStore.getState();
  const changed = [...new Set(ids)].flatMap((id) => {
    const highlight = highlights.find((existing) => existing.id === id);
    return highlight ? [change(highlight)] : [];
  });
  return updateHighlights(changed);
}

/** Hides or shows the regions' highlights, keeping their style. */
export function setRegionsHidden(
  browserStore: BrowserStoreInstance,
  ids: readonly string[],
  hidden: boolean,
) {
  return updateRegions(browserStore, ids, ({ hidden: _hidden, ...shown }) =>
    hidden ? { ...shown, hidden: true } : shown,
  );
}

export type SetRegionsColorResult =
  | BrowserHighlightMutationResult
  | MutationFailure<"INVALID_COLOR">;

/**
 * Colors the regions' highlights, keeping everything else about them. With `show`, it also
 * shows any that are hidden.
 */
export function setRegionsColor(
  browserStore: BrowserStoreInstance,
  ids: readonly string[],
  color: string,
  { show = false } = {},
): SetRegionsColorResult {
  if (!isHexColor(color))
    return { ok: false, code: "INVALID_COLOR", error: `${hexColorMessage}: ${color}` };
  return updateRegions(browserStore, ids, (highlight) => {
    if (!show) return { ...highlight, color };
    const { hidden: _hidden, ...shown } = highlight;
    return { ...shown, color };
  });
}

/** Renames a region. A blank name is ignored, keeping the one it has. */
export function renameRegion(browserStore: BrowserStoreInstance, id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return { ok: true } as const;
  return updateRegions(browserStore, [id], (highlight) => ({ ...highlight, name: trimmed }));
}

/** Moves a region to `region`, keeping its name and style. */
export function moveRegion(browserStore: BrowserStoreInstance, id: string, region: GenomicRegion) {
  return updateRegions(browserStore, [id], (highlight) => ({ ...highlight, region }));
}

/**
 * Colors a region's highlight and shows it, or, given null, hides it and keeps its color for
 * showing it again.
 */
export function setRegionColor(
  browserStore: BrowserStoreInstance,
  id: string,
  color: string | null,
): SetRegionsColorResult {
  if (color === null) return setRegionsHidden(browserStore, [id], true);
  return setRegionsColor(browserStore, [id], color, { show: true });
}

/** A highlight without a chromosome is drawn on whichever chromosome is shown. */
export function regionOf(highlight: Highlight, shownChromosome: string): GenomicRegion {
  const { chromosome = shownChromosome, start, end } = highlight.region;
  return { chromosome, start, end };
}

export const sameRegion = (a: GenomicRegion, b: GenomicRegion) =>
  a.chromosome === b.chromosome && a.start === b.start && a.end === b.end;

/** A position as regions show it, with its digits grouped by commas. */
export const formatPosition = (position: number) => position.toLocaleString("en-US");

/** `region`'s positions as a person reads them: one-based and inclusive, without a chromosome. */
export const positionsText = (region: Pick<GenomicRegion, "start" | "end">) =>
  `${formatPosition(region.start + 1)}-${formatPosition(region.end)}`;

export type RegionTextResult = { ok: true; region: GenomicRegion } | { ok: false; error: string };

const regionTextFormat = "Enter coordinates like chr11:5,225,001-5,305,000";

/**
 * The region typed or pasted as one box of text, such as `chr11:5,225,001-5,305,000`, or why it
 * is not one. Positions are one-based and inclusive, as regions show them; three BED fields read
 * as BED. The region must lie on one of the assembly's chromosomes, within its length; the
 * chromosome's name may be typed in any case, such as `chrx`.
 */
export function regionFromText(text: string, assembly: AssemblyDefinition): RegionTextResult {
  let typed: GenomicRegion;
  try {
    typed = parseDisplayRegion(text);
  } catch {
    return { ok: false, error: regionTextFormat };
  }
  const chromosome = chromosomeNamed(typed.chromosome, assembly);
  if (chromosome === undefined)
    return { ok: false, error: `${typed.chromosome} is not a chromosome in ${assembly.id}` };
  const result = normalizeRegion({ ...typed, chromosome }, assembly);
  if (result.ok && !result.clamped) return { ok: true, region: result.region };
  if (!result.ok && (result.code === "REVERSED_REGION" || result.code === "ZERO_WIDTH_REGION"))
    return { ok: false, error: "End must be after start" };
  // Positions too large to count exactly are not coordinates at all.
  if (!result.ok && result.code !== "OUTSIDE_CHROMOSOME")
    return { ok: false, error: regionTextFormat };
  const length = formatPosition(assembly.chromosomes[chromosome]);
  return {
    ok: false,
    error: `Coordinates must be within ${chromosome}, which runs from 1 to ${length}`,
  };
}

/**
 * The assembly's name for `typed`: the chromosome it names exactly, or else the only one it
 * names ignoring case. Names that differ only in case are never mistaken for each other.
 */
function chromosomeNamed(typed: string, assembly: AssemblyDefinition) {
  if (Object.hasOwn(assembly.chromosomes, typed)) return typed;
  const folded = typed.toLowerCase();
  const matches = Object.keys(assembly.chromosomes).filter((name) => name.toLowerCase() === folded);
  return matches.length === 1 ? matches[0] : undefined;
}
