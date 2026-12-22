import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { CollectionsRequestError, createCollectionsClient } from "./client";
import { loadTracks } from "./loadTracks";
import type { Collection } from "./schema";

/**
 * Add copies of the account's Default tracks to a new session's track store, as adding a
 * collection's tracks does. Reads them from the server each time, as this tab's collections may
 * be behind another tab's or an agent's changes. Rejects with a message to show when they can't be
 * read or added, rather than starting the session with other tracks.
 */
export async function addDefaultTracks(
  trackStore: TrackStoreInstance,
  assembly: string,
  signal: AbortSignal,
) {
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
  const outcome = loadTracks(
    trackStore,
    (defaults?.tracks ?? []).map(({ entry }) => ({ entry, library: false })),
  );
  if (!outcome.ok)
    throw new Error(
      `Could not add your default tracks, so no session was created. ${outcome.error}`,
    );
}
