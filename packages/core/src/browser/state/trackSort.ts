import type { AnyTrackInstance } from "../../modules/types";

/** A value a track is sorted by. `null`, `undefined`, and `NaN` mean the track has none. */
export type TrackSortValue = string | number | boolean | null | undefined;

/** One field people can sort tracks by. */
export type TrackSortOption = {
  /** Unique within the dialog's options; used to remember the applied sort. */
  id: string;
  label: string;
  /** Reads the value this option sorts a track by. */
  value: (track: AnyTrackInstance) => TrackSortValue;
};

export type TrackSortDirection = "ascending" | "descending";

/** One level of a sort: an option and the direction it orders tracks in. */
export type TrackSortRule = { option: TrackSortOption; direction: TrackSortDirection };

// Natural, case-insensitive order, so "rep2" sorts before "rep10".
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
// Where each type sorts when one field mixes them, in ascending order.
const typeRank = { number: 0, string: 1, boolean: 2 } as const;

/** A kind of value tracks hold for an option: `string` is text. */
export type TrackSortValueType = keyof typeof typeRank;

/** Title, type, and metadata fields available on the supplied tracks. */
export function getTrackSortFields(tracks: readonly AnyTrackInstance[]): TrackSortOption[] {
  const names = new Set(tracks.flatMap(({ metadata }) => Object.keys(metadata ?? {})));
  return [
    { id: "title", label: "Title", value: ({ base }) => base.title },
    { id: "type", label: "Track type", value: ({ type }) => type },
    ...[...names].toSorted(collator.compare).map(
      (name): TrackSortOption => ({
        id: `meta:${name}`,
        label: name,
        value: ({ metadata }) =>
          metadata && Object.hasOwn(metadata, name) ? metadata[name] : undefined,
      }),
    ),
  ];
}

/** Value kinds for each field, in ascending sort order. Missing values have no kind. */
export function getTrackSortValueTypes(
  tracks: readonly AnyTrackInstance[],
  options: readonly TrackSortOption[],
): Map<string, TrackSortValueType[]> {
  return new Map(
    options.map(({ id, value }) => {
      const types = new Set<TrackSortValueType>();
      for (const track of tracks) {
        const trackValue = value(track);
        if (hasValue(trackValue)) {
          types.add(typeOf(trackValue));
        }
      }
      return [id, [...types].sort((a, b) => typeRank[a] - typeRank[b])];
    }),
  );
}

/** Stable sort using one track's field values per item, whether the item is a track or a set. */
export function sortTrackItems<Item>(
  items: readonly Item[],
  rules: readonly TrackSortRule[],
  getTrack: (item: Item) => AnyTrackInstance,
): Item[] {
  const ordered = items.map((item) => {
    const track = getTrack(item);
    return { item, values: rules.map(({ option }) => option.value(track)) };
  });
  ordered.sort((a, b) => {
    for (const [level, { direction }] of rules.entries()) {
      const comparison = compareForRule(a.values[level], b.values[level], direction);
      if (comparison !== 0) {
        return comparison;
      }
    }
    return 0;
  });
  return ordered.map(({ item }) => item);
}

function compareForRule(a: TrackSortValue, b: TrackSortValue, direction: TrackSortDirection) {
  // Missing values stay last whichever way the rule orders, as in spreadsheets.
  if (!hasValue(a) || !hasValue(b)) {
    return Number(hasValue(b)) - Number(hasValue(a));
  }
  const comparison = compareValues(a, b);
  return direction === "descending" ? -comparison : comparison;
}

/** NaN counts as no value: compared as a number, it would leave the whole sort inconsistent. */
function hasValue(value: TrackSortValue): value is string | number | boolean {
  return value !== null && value !== undefined && !Number.isNaN(value);
}

function compareValues(a: string | number | boolean, b: string | number | boolean) {
  if (typeof a !== typeof b) {
    return typeRank[typeOf(a)] - typeRank[typeOf(b)];
  }
  if (typeof a === "string") {
    return collator.compare(a, b as string);
  }
  // Numbers order numerically, and false comes before true.
  return Number(a) - Number(b);
}

function typeOf(value: string | number | boolean) {
  return typeof value as keyof typeof typeRank;
}
