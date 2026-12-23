import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { CollectionsRequestError, createCollectionsClient } from "./client";
import { sessionTrack } from "./loadTracks";
import type { Collection } from "./schema";

const list = new Intl.ListFormat("en-US");

/**
 * Add copies of the account's Default tracks to a new session's track store, every one of them,
 * even two of the same file. Reads them from the server each time, as this tab's collections may
 * be behind another tab's or an agent's changes. Rejects with a message to show when they can't be
 * read, rather than starting the session with other tracks. Tracks a session can't show are left
 * out, resolving a message that names them.
 */
export async function addDefaultTracks(
  trackStore: TrackStoreInstance,
  assembly: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  let collections: readonly Collection[];
  try {
    ({ collections } = await createCollectionsClient().list(assembly, signal));
  } catch (error) {
    // The code tells the session that the user has signed out.
    const code = error instanceof CollectionsRequestError ? error.code : "UNAVAILABLE";
    throw new CollectionsRequestError(
      code,
      "Could not read your default tracks, so no session was created. Try again.",
    );
  }
  const defaults = collections.find(({ builtIn }) => builtIn === "defaultTracks");
  // One at a time, so that one the track modules refuse keeps out no other. The server stores such
  // a track when two tabs' edits don't fit together, as it doesn't load the modules.
  const refused = (defaults?.tracks ?? []).filter(
    ({ entry }) =>
      !trackStore.getState().applyTrackChanges({ add: [sessionTrack({ entry, library: false })] })
        .ok,
  );
  if (refused.length === 0) return undefined;
  const titles = list.format(refused.map(({ entry }) => `“${entry.base.title}”`));
  return refused.length === 1
    ? `This session started without ${titles}, whose settings don’t fit its type. Fix or remove it in Default tracks.`
    : `This session started without ${titles}, whose settings don’t fit their types. Fix or remove them in Default tracks.`;
}
