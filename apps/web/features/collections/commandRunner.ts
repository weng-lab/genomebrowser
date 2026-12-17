import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import {
  runBrowserCommands,
  type CommandFailure,
  type CommandRunner,
} from "../../platform/commands";
import { CollectionsRequestError, createCollectionsClient } from "./client";
import { collectionCommands, type CollectionsTabApp } from "./commands";
import { libraryCollections, libraryTrackSetTitle, readLibraryCollection } from "./library";
import { loadTracks, type TrackToLoad } from "./loadTracks";
import { collectionTrackIdSchema } from "./schema";

type CollectionsClient = ReturnType<typeof createCollectionsClient>;

/** A collection or Library track an agent named, ready to load. */
type NamedTrack = TrackToLoad & { id: string };

const cancelled = {
  ok: false,
  code: "CANCELLED",
  error: "The command stopped before the tracks were added",
} as const;

const list = new Intl.ListFormat("en-US");

/**
 * The tracks `ids` name, in order, once each: Library tracks of the assembly, read from their
 * collections' files, and the user's collection tracks, from a fresh listing of their
 * collections. Fails, naming them, if any ID names no track of the assembly.
 */
async function findTracks(
  client: CollectionsClient,
  assembly: string,
  ids: readonly string[],
  signal: AbortSignal,
): Promise<{ ok: true; tracks: NamedTrack[] } | CommandFailure> {
  const wanted = [...new Set(ids)];
  // The user's track IDs are UUIDs; any other ID can only name a Library track.
  const fromLibrary = wanted.filter((id) => !collectionTrackIdSchema.safeParse(id).success);
  const shelved = new Set(libraryCollections(assembly).map(({ id }) => id));
  const opened = [...new Set(fromLibrary.map((id) => id.split("::")[0]))].filter((id) =>
    shelved.has(id),
  );
  const found = new Map<string, TrackToLoad>();
  try {
    const [library, mine] = await Promise.all([
      Promise.all(opened.map(readLibraryCollection)),
      fromLibrary.length < wanted.length ? client.list(assembly, signal) : undefined,
    ]);
    for (const { tracks } of library)
      for (const { id, entry } of tracks) found.set(id, { entry, library: true });
    for (const { tracks } of mine?.collections ?? [])
      for (const { id, entry } of tracks) found.set(id, { entry, library: false });
  } catch (error) {
    if (signal.aborted) return cancelled;
    if (error instanceof CollectionsRequestError)
      return { ok: false, code: error.code, error: error.message };
    return { ok: false, code: "UNAVAILABLE", error: "The Library could not load. Try again." };
  }
  const missing = wanted.filter((id) => !found.has(id));
  if (missing.length > 0)
    return {
      ok: false,
      code: "TRACK_NOT_FOUND",
      error: `No ${assembly} collection track has the ID ${list.format(missing)}. Use IDs from find_collection_tracks.`,
    };
  return { ok: true, tracks: wanted.map((id) => ({ id, ...found.get(id)! })) };
}

/**
 * The track sets adding `tracks` makes, as the Collections page adds them: one for each Library
 * collection marked `addsAsTrackSet` whose every track is among them, named after it, however
 * many other tracks they come with.
 */
function trackSets(tracks: readonly NamedTrack[]) {
  const byCollection = Map.groupBy(
    tracks.filter(({ library }) => library),
    ({ id }) => id.split("::")[0],
  );
  return [...byCollection.values()].flatMap((grouped) => {
    const title = libraryTrackSetTitle(grouped.map(({ id }) => id));
    return title === undefined ? [] : [{ title, tracks: grouped }];
  });
}

/**
 * Returns a `CommandRunner` for the collections commands that run in the tab
 * (`add_collection_tracks`), acting on the open session's `stores`.
 */
export function createCollectionsCommandRunner(
  stores: Pick<GenomeBrowserStores, "useBrowserStore" | "useTrackStore">,
  client: CollectionsClient = createCollectionsClient(),
): CommandRunner {
  const app: CollectionsTabApp = {
    async addCollectionTracks(trackIds, signal) {
      const assembly = stores.useBrowserStore.getState().assembly.id;
      const found = await findTracks(client, assembly, trackIds, signal);
      if (!found.ok) return found;
      if (signal.aborted) return cancelled;
      const outcome = loadTracks(stores.useTrackStore, found.tracks, trackSets(found.tracks));
      if (!outcome.ok) return outcome;
      const loaded = new Set(outcome.loaded);
      const described = ({ id, entry }: NamedTrack) => ({
        id,
        title: entry.base.title,
        type: entry.type,
      });
      return {
        ok: true,
        added: outcome.loaded.map((track, index) => ({
          ...described(track),
          id: outcome.ids[index],
        })),
        skipped: found.tracks.filter((track) => !loaded.has(track)).map(described),
      };
    },
  };
  return (message, context) => runBrowserCommands(collectionCommands, app, message, context);
}
