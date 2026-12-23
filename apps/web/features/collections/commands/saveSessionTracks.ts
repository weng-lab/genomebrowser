import { z } from "zod";
import { maxSessionTracks } from "../../browser/limits";
import { entryFromTrack } from "../trackEntry";
import { trackFile } from "../trackFile";
import {
  collectionSummary,
  collectionSummarySchema,
  defineAccountCommand,
  destinationParams,
  saveTo,
} from "./define";

const list = new Intl.ListFormat("en-US");

export const saveSessionTracks = defineAccountCommand({
  name: "save_session_tracks",
  description:
    "Save copies of the session's tracks to one of the user's collections, as the Save session tracks button does: to the collection named, to a new collection, or to the default collection when neither is given. Each copy keeps the track's title, display settings, configuration, and metadata; later changes to the session track or its copy stay separate. Copies go at the end of the collection, in the order given, even when it already holds a track of the same file. Saves the session as it last saved, so tracks added a moment ago in a tab may not be there yet. Tracks without a file, such as the ruler, can't be saved. Saves every track or none. Returns the collection and each saved track's new collection track ID with the session track ID it came from.",
  params: z.strictObject({
    sessionTrackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxSessionTracks)
      .optional()
      .describe(
        "Session track IDs from list_tracks, in the order to save them. Omit to save every track with a file, in the session's order.",
      ),
    ...destinationParams,
  }),
  result: z.strictObject({
    collection: collectionSummarySchema,
    saved: z.array(
      z.strictObject({
        id: z.string().describe("The collection track's ID."),
        sessionTrackId: z.string(),
        title: z.string(),
        type: z.string(),
      }),
    ),
  }),
  async run(app, { sessionTrackIds, ...destination }) {
    const tracks = await app.sessionTracks();
    const byId = new Map(tracks.map((track) => [track.base.id, track]));
    const wanted = sessionTrackIds && [...new Set(sessionTrackIds)];
    const chosen = wanted
      ? wanted.flatMap((id) => byId.get(id) ?? [])
      : tracks.filter((track) => trackFile(track) !== undefined);
    if (wanted) {
      const missing = wanted.filter((id) => !byId.has(id));
      if (missing.length > 0)
        return {
          ok: false,
          code: "TRACK_NOT_FOUND",
          error: `The session has no track with the ID ${list.format(missing)}. Use IDs from list_tracks.`,
        };
      const fileless = chosen.filter((track) => trackFile(track) === undefined);
      if (fileless.length > 0)
        return {
          ok: false,
          code: "NO_FILE",
          error: `${list.format(fileless.map(({ base }) => base.title))} show${fileless.length === 1 ? "s" : ""} no file, so can't be saved to a collection.`,
        };
    }
    if (chosen.length === 0)
      return { ok: false, code: "NO_TRACKS", error: "The session has no tracks with a file." };
    const saved = await saveTo(
      app,
      destination,
      chosen.map((track) => ({ entry: entryFromTrack(track) })),
    );
    if (!saved.ok) return saved;
    const { collection, added } = saved.value;
    return {
      ok: true,
      value: {
        collection: collectionSummary(collection),
        saved: chosen.map(({ base, type }, index) => ({
          id: added[index],
          sessionTrackId: base.id,
          title: base.title,
          type,
        })),
      },
    };
  },
});
