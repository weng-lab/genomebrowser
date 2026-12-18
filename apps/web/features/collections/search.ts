import type { TrackEntry } from "./schema";

/** A metadata value as tracks store it. */
type MetadataValue = string | number | boolean | null;

/** A track a search looks through: a Library track or one of the user's, with its collection. */
export type SearchedTrack = {
  id: string;
  collection: { id: string; name: string };
  entry: TrackEntry;
};

/** What a search asks for. Every part given must match. */
export type TrackSearch = {
  /** Words that must each appear, ignoring case, in the track's title, type, or a metadata value. */
  query?: string;
  /**
   * Values that metadata fields must hold. Field names and text values match ignoring case;
   * numbers and true or false must be equal.
   */
  metadata?: Readonly<Record<string, MetadataValue>>;
};

/** A metadata field across the tracks a search found. */
export type FieldSummary = {
  name: string;
  /** How many of the tracks have it. */
  tracks: number;
  /** How many values it holds across them. */
  distinctValues: number;
  /** Each value and how many tracks hold it, most first, when the field has few values. */
  values?: { value: MetadataValue; tracks: number }[];
};

/** Fields with more values than this list none, as their values are mostly unique labels. */
export const maxListedValues = 25;

const folded = (value: MetadataValue) =>
  typeof value === "string" ? value.toLocaleLowerCase("en-US") : value;

/** The tracks that match `search`, in the order given. */
export function searchTracks<T extends SearchedTrack>(
  tracks: readonly T[],
  { query = "", metadata = {} }: TrackSearch,
): T[] {
  const words = query.toLocaleLowerCase("en-US").split(/\s+/).filter(Boolean);
  const wanted = Object.entries(metadata).map(
    ([name, value]) => [name.toLocaleLowerCase("en-US"), folded(value)] as const,
  );
  return tracks.filter(({ entry }) => {
    const fields = Object.entries(entry.metadata ?? {});
    const matchesFields = wanted.every(([name, value]) =>
      fields.some(
        ([field, held]) => field.toLocaleLowerCase("en-US") === name && folded(held) === value,
      ),
    );
    if (!matchesFields) return false;
    const text = [entry.base.title, entry.type, ...fields.map(([, held]) => String(held))]
      .join("\n")
      .toLocaleLowerCase("en-US");
    return words.every((word) => text.includes(word));
  });
}

/**
 * The metadata fields `tracks` hold, in the order they first appear, with how many tracks hold
 * each and, for fields with at most `maxListedValues` values, each value with its count.
 */
export function summarizeFields(tracks: readonly SearchedTrack[]): FieldSummary[] {
  const fields = new Map<string, Map<string, { value: MetadataValue; tracks: number }>>();
  const holders = new Map<string, number>();
  for (const { entry } of tracks) {
    for (const [name, value] of Object.entries(entry.metadata ?? {})) {
      holders.set(name, (holders.get(name) ?? 0) + 1);
      let values = fields.get(name);
      if (!values) fields.set(name, (values = new Map()));
      // JSON tells 1 from "1", as the stored values do.
      const key = JSON.stringify(value);
      const counted = values.get(key);
      if (counted) counted.tracks += 1;
      else values.set(key, { value, tracks: 1 });
    }
  }
  return [...fields].map(([name, values]) => ({
    name,
    tracks: holders.get(name) ?? 0,
    distinctValues: values.size,
    ...(values.size <= maxListedValues && {
      values: [...values.values()].toSorted((a, b) => b.tracks - a.tracks),
    }),
  }));
}
