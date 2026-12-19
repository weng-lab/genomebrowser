import { z } from "zod";
import { maxTracksPerRequest } from "../schema";
import {
  collectionSummary,
  collectionSummarySchema,
  defineAccountCommand,
  userCollection,
} from "./define";

const list = new Intl.ListFormat("en-US");

export const moveCollectionTracks = defineAccountCommand({
  name: "move_collection_tracks",
  description:
    "Move tracks from one of the user's collections to another, as Move to on the Collections page does. The tracks keep their IDs and settings and go at the end of the other collection, in the order they had. Move the tracks of one collection at a time. Library tracks can't be moved; copy them with copy_collection_tracks. Moves every track or none. Returns both collections and the tracks moved.",
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxTracksPerRequest)
      .describe("IDs of tracks of one of the user's collections, from find_collection_tracks."),
    collectionId: z
      .string()
      .min(1)
      .describe("The ID of the user's collection to move them to, from list_collections."),
  }),
  result: z.strictObject({
    from: collectionSummarySchema,
    to: collectionSummarySchema,
    moved: z.array(z.strictObject({ id: z.string(), title: z.string(), type: z.string() })),
  }),
  async run(app, { trackIds, collectionId }) {
    const target = await userCollection(app, collectionId);
    if (!target.ok) return target;
    const collections = await app.collections();
    const wanted = [...new Set(trackIds)];
    const holding = new Map(
      collections.flatMap((collection) =>
        collection.tracks.map((track) => [track.id, { collection, track }] as const),
      ),
    );
    const missing = wanted.filter((id) => !holding.has(id));
    if (missing.length > 0)
      return {
        ok: false,
        code: "TRACK_NOT_FOUND",
        error: `No ${app.assembly} collection of the user's has a track with the ID ${list.format(missing)}. Use IDs from find_collection_tracks; Library tracks can't be moved, only copied.`,
      };
    const sources = new Set(wanted.map((id) => holding.get(id)!.collection));
    if (sources.size > 1)
      return {
        ok: false,
        code: "INVALID_PARAMS",
        error: `The tracks are in ${list.format([...sources].map(({ name }) => name))}. Move the tracks of one collection at a time.`,
      };
    const [source] = sources;
    const moved = await app.moveTracks(source.id, collectionId, wanted);
    if (!moved.ok) return moved;
    return {
      ok: true,
      value: {
        from: collectionSummary(moved.value.from),
        to: collectionSummary(moved.value.to),
        moved: moved.value.moved.map((id) => {
          const { entry } = holding.get(id)!.track;
          return { id, title: entry.base.title, type: entry.type };
        }),
      },
    };
  },
});
