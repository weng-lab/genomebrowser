import { typesOfSameFormat } from "../browser/urlTracks";
import type { UrlTrackType } from "../browser/urlTrackTypes";
import { trackUrls } from "../browser/trackUrls";
import type { TrackEntry } from "./schema";
import { trackKind } from "./search";
import type { RowStatus, TrackTableRow } from "./tableRows";
import { entryColor, entryColors, entryDisplays, entryHeights } from "./trackEdits";
import type { TrackRow } from "./views";

/** A track's main file's URL, or how many files it reads. */
function entrySource({ config }: TrackEntry) {
  const urls = Object.values(trackUrls(config));
  return urls.length === 1 ? urls[0] : `${urls.length} files`;
}

/**
 * One of the user's collection tracks as the table edits it. Its type can change to another that
 * reads the same format; while one is being checked, or was refused, the row shows it as
 * `changingTo`.
 */
export function savedTableRow(
  track: TrackRow,
  status: RowStatus,
  changingTo?: UrlTrackType,
): TrackTableRow {
  const { id, title, entry, fileType, inSession } = track;
  return {
    id,
    title,
    type: trackKind(changingTo ?? entry.type).kind,
    types: typesOfSameFormat(entry.type).map((type) => ({ type, label: trackKind(type).kind })),
    fileType,
    display: entry.base.display,
    displays: entryDisplays(entry),
    color: entryColor(entry),
    colors: entryColors(entry),
    ...entryHeights(entry),
    metadata: entry.metadata ?? {},
    source: entrySource(entry),
    status,
    inSession,
    track,
  };
}

/** A Library track as the table lists it, which can't be edited. */
export function libraryTableRow(track: TrackRow): TrackTableRow {
  const { id, title, kind, fileType, entry, inSession } = track;
  return {
    id,
    title,
    type: kind,
    types: [],
    fileType,
    display: entry.base.display,
    displays: [],
    color: undefined,
    colors: undefined,
    height: undefined,
    leastHeight: undefined,
    metadata: entry.metadata ?? {},
    source: entrySource(entry),
    status: saved,
    inSession,
    track,
  };
}

/** The status of a track with nothing left to save, the same for all of them. */
export const saved: RowStatus = { kind: "saved" };
