import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import { trackHeightFromRowCount } from "@weng-lab/genomebrowser-tracks/shared";
import { isHexColor } from "../../platform/color";
import { takesHeight } from "../browser/trackModules";
import type { TrackEntry } from "./schema";
import { sameJson } from "./trackChanges";
import { entryTrack, rowsOf } from "./trackEdits";
import { entryFromTrack } from "./trackEntry";
import { trackFile } from "./trackFile";

// Tracks that show the same file are versions of one track, whichever collection, session, or
// Library they are in. Two versions are the same when everything people can set is.

/** How the open session stands with a collection's or the Library's track. */
export type InSession =
  /** It shows no version of the track. */
  | { state: "none" }
  /** It shows this version, in `tracks`. */
  | { state: "this"; tracks: readonly AnyTrackInstance[] }
  /** It shows only other versions, in `tracks`; `differing` says in words how each differs. */
  | {
      state: "other";
      tracks: readonly AnyTrackInstance[];
      differing: readonly (readonly string[])[];
    };

const notShown: InSession = { state: "none" };

/** How a session showing `tracks` stands with each entry it's asked about. */
export function sessionVersions(
  tracks: readonly AnyTrackInstance[],
): (entry: TrackEntry) => InSession {
  const byFile = Map.groupBy(tracks, trackFile);
  return (entry) => {
    const file = trackFile(entry);
    const versions = file === undefined ? undefined : byFile.get(file);
    if (!versions) return notShown;
    const differing = versions.map((track) => versionDifferences(entry, entryFromTrack(track)));
    const same = versions.filter((_, index) => differing[index].length === 0);
    return same.length > 0
      ? { state: "this", tracks: same }
      : { state: "other", tracks: versions, differing };
  };
}

/** `tracks` without those that are the same version of a track as one before them. */
export function distinctVersions<T extends { entry: TrackEntry }>(tracks: readonly T[]): T[] {
  const kept = new Map<string, TrackEntry[]>();
  return tracks.filter(({ entry }) => {
    const file = trackFile(entry);
    if (file === undefined) return true;
    const versions = kept.get(file) ?? [];
    if (versions.some((version) => sameVersion(version, entry))) return false;
    kept.set(file, [...versions, entry]);
    return true;
  });
}

/** Whether two entries of one track are the same version. */
export const sameVersion = (first: TrackEntry, second: TrackEntry) =>
  versionDifferences(first, second).length === 0;

/** What differs between two versions of a track, in words, or nothing when they are the same. */
function versionDifferences(first: TrackEntry, second: TrackEntry): string[] {
  const [a, b] = [completeEntry(first), completeEntry(second)];
  const settings = ({ config: { rowHeight: _rowHeight, ...rest } }: TrackEntry) => rest;
  return [
    ...(a.base.title === b.base.title ? [] : ["name"]),
    ...(a.base.color === b.base.color ? [] : ["color"]),
    ...(a.base.display === b.base.display ? [] : ["display"]),
    ...(setHeight(a) === setHeight(b) ? [] : ["height"]),
    ...(sameJson(settings(a), settings(b)) ? [] : ["settings"]),
    ...(sameJson(a.metadata ?? {}, b.metadata ?? {}) ? [] : ["metadata"]),
  ];
}

/**
 * An entry to compare: with any settings it was saved without at their defaults, as a session's
 * tracks have them and the Library's files don't, and its colors in lowercase, as the color picker
 * saves them, though spreadsheets and agents may give them in uppercase.
 */
function completeEntry(entry: TrackEntry): TrackEntry {
  const track = entryTrack(entry, "compared");
  const { base, config, ...rest } = track ? entryFromTrack(track) : entry;
  return {
    ...rest,
    base: { ...base, color: base.color.toLowerCase() },
    config: lowercaseColors(config) as TrackEntry["config"],
  };
}

/** Settings with every color in them in lowercase, such as methylC's for each channel. */
function lowercaseColors(value: unknown): unknown {
  if (typeof value === "string") return isHexColor(value) ? value.toLowerCase() : value;
  if (Array.isArray(value)) return value.map(lowercaseColors);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, setting]) => [name, lowercaseColors(setting)]),
  );
}

/**
 * Whether drawing a track sets its height, as genes and BigBeds do when the rows in view change.
 * What people set for these is the height of a row, among their settings.
 */
const drawsOwnHeight = ({ type, config }: TrackEntry) =>
  !takesHeight(type) || typeof config.rowHeight === "number";

/** The height people set for a track. */
const setHeight = (entry: TrackEntry) =>
  drawsOwnHeight(entry) ? entry.config.rowHeight : entry.base.height;

/**
 * The height a track has once `next` takes the place of `current`: the current one, where drawing
 * sets it, so the track doesn't jump until it's drawn again.
 */
export function heightAfter(next: TrackEntry, current: { height: number }) {
  return drawsOwnHeight(completeEntry(next)) ? current.height : next.base.height;
}

/**
 * A collection's entry with the session track's version saved over it. Where rows set its height,
 * it keeps its number of rows at the session's row height, as the session's height is only what
 * the rows in view take.
 */
export function entryWithVersion(entry: TrackEntry, track: AnyTrackInstance): TrackEntry {
  const next = entryFromTrack(track);
  const { rowHeight } = next.config;
  const rows = rowsOf(entry);
  const height =
    rows !== undefined && typeof rowHeight === "number"
      ? trackHeightFromRowCount(rows, rowHeight)
      : heightAfter(next, entry.base);
  return { ...next, base: { ...next.base, height } };
}
