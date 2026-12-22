import { getOrderedTracks, retainTrackMembership } from "@weng-lab/genomebrowser/track-order";
import { z } from "zod";
import { defineStateCommand } from "./define";

const list = new Intl.ListFormat("en-US");

export const removeTracks = defineStateCommand({
  name: "remove_tracks",
  access: "write",
  removes: true,
  description:
    "Remove tracks from the session, as Remove on a track's menu does. A track set keeps its other tracks; one left with a single track dissolves. The session keeps no copy: to bring a track back, add it again, such as with add_collection_tracks or add_tracks_from_urls, and it comes back at the bottom with its saved settings. The user's Agent removals setting decides whether this runs: it may ask the user first, or refuse. Removes every track or none. Get track IDs from list_tracks. Returns the tracks removed.",
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, "Track IDs must not repeat")
      .describe("IDs of the tracks to remove, from list_tracks."),
  }),
  result: z.strictObject({
    removed: z.array(z.strictObject({ id: z.string(), title: z.string(), type: z.string() })),
  }),
  run(snapshot, { trackIds }) {
    const shown = new Set(snapshot.tracks.map(({ base }) => base.id));
    const missing = trackIds.filter((id) => !shown.has(id));
    if (missing.length > 0)
      return {
        ok: false,
        code: "TRACK_NOT_FOUND",
        error: `The session has no track with the ID ${list.format(missing)}. Get IDs from list_tracks.`,
      };
    const removing = new Set(trackIds);
    const kept = snapshot.tracks.filter(({ base }) => !removing.has(base.id));
    // As the browser's own removal does: sets lose the tracks, and a set left with one dissolves.
    const membership = retainTrackMembership(kept, {
      pinnedTrackIds: snapshot.pinnedTrackIds,
      trackSets: snapshot.trackSets ?? [],
      hiddenTrackIds: snapshot.hiddenTrackIds ?? [],
    });
    const { tracks } = getOrderedTracks(kept, membership.pinnedTrackIds, membership.trackSets);
    const { trackSets: _trackSets, hiddenTrackIds: _hiddenTrackIds, ...rest } = snapshot;
    return {
      ok: true,
      value: {
        removed: snapshot.tracks
          .filter(({ base }) => removing.has(base.id))
          .map(({ base, type }) => ({ id: base.id, title: base.title, type })),
      },
      snapshot: {
        ...rest,
        tracks,
        pinnedTrackIds: [...membership.pinnedTrackIds],
        ...(membership.trackSets.length > 0 && {
          trackSets: membership.trackSets.map((set) => ({ ...set, trackIds: [...set.trackIds] })),
        }),
        ...(membership.hiddenTrackIds.length > 0 && {
          hiddenTrackIds: [...membership.hiddenTrackIds],
        }),
      },
    };
  },
});
