import {
  getTrackBlocks,
  type AnyTrackInstance,
  type TrackSortRule,
  type TrackSortValue,
  type TrackStore,
} from "@weng-lab/genomebrowser";
import { getTrackSortOrder } from "@weng-lab/genomebrowser-ui";

/** What Manage tracks shows of a sort before it is applied. */
export type SortPreview = {
  /** Every track ID, in the order the sort gives. */
  order: string[];
  /**
   * What each block sorts by, keyed by its first track's ID: that track's values, or `null` for
   * a pinned block, which is not sorted.
   */
  values: Record<string, string | null>;
};

/** Said of a pinned block, which keeps its place at the top. */
export const notSorted = "Not sorted";

/**
 * The order `rules` would give the tracks, as `applyTrackSort` would commit it, and the values
 * each standalone track or track set sorts by: a set's are its first track's.
 */
export function getSortPreview(
  state: Pick<TrackStore, "tracks" | "order" | "trackSets" | "pinnedTrackIds">,
  rules: readonly TrackSortRule[],
): SortPreview {
  const byId = new Map(state.tracks.map((track) => [track.base.id, track]));
  // Built from entries, so an ID such as `__proto__` becomes a key rather than a prototype.
  const values = Object.fromEntries(
    getTrackBlocks(state).flatMap(({ pinned, trackIds }) => {
      const first = byId.get(trackIds[0]);
      return first ? [[first.base.id, pinned ? null : sortValuesLabel(first, rules)]] : [];
    }),
  ) as Record<string, string | null>;
  return { order: getTrackSortOrder(state, rules), values };
}

/**
 * A track's values for each rule, in priority order: text as it is, blank text, a number, or
 * true or false after its option's name, and "No" and the name when it has none. "No values" when it has
 * none for any of several rules. A value that is its title, which its row shows already, is left
 * out, so a sort by title alone gives an empty label.
 */
export function sortValuesLabel(track: AnyTrackInstance, rules: readonly TrackSortRule[]) {
  const values = rules
    .map(({ option }) => ({ label: option.label, value: option.value(track) }))
    .filter(({ value }) => value !== track.base.title);
  if (values.length > 1 && !values.some(({ value }) => hasValue(value))) return "No values";
  return values.map(({ label, value }) => formatValue(label, value)).join(", ");
}

function formatValue(label: string, value: TrackSortValue) {
  if (!hasValue(value)) return `No ${label}`;
  if (typeof value === "boolean") return `${label}: ${value ? "yes" : "no"}`;
  if (typeof value === "number") return `${label} ${value}`;
  return value.trim() === "" ? `${label}: blank` : value;
}

/** As the sort counts them: `null`, `undefined`, and `NaN` are no value. */
function hasValue(value: TrackSortValue): value is string | number | boolean {
  return value !== null && value !== undefined && !Number.isNaN(value);
}
