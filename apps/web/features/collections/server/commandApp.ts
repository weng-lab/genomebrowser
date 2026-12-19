import "server-only";
import type { CommandOutcome } from "../../../platform/commands";
import type { BrowserSnapshot } from "../../browser/snapshot";
import type { CollectionsAccountApp } from "../commands";
import { CollectionsError } from "../schema";
import { readLibraryCollectionOnce } from "./libraryFiles";
import type { Collections } from "./collections";

/**
 * What collections commands read and change on the server for an agent: the acting user's
 * `collections` and the Library, for the assembly of `session`, the session the agent works in.
 * After each change it calls `changed`, which tells the session's open tabs; a failure to tell
 * them is logged, as the change is made. Library files are parsed once per server.
 */
export function createCollectionsAccountApp({
  collections,
  session,
  changed,
}: {
  collections: Collections;
  session: BrowserSnapshot;
  changed: () => Promise<void>;
}): CollectionsAccountApp {
  const { assembly } = session.browser;

  /** The outcome of a change, with the server's refusals as failures. */
  async function change<T>(write: () => Promise<T>): Promise<CommandOutcome<T>> {
    let value: T;
    try {
      value = await write();
    } catch (error) {
      if (!(error instanceof CollectionsError)) throw error;
      return { ok: false, code: error.code, error: error.message };
    }
    try {
      await changed();
    } catch (error) {
      console.error("Could not tell the session's tabs that its collections changed", error);
    }
    return { ok: true, value };
  }

  return {
    assembly,
    collections: async () => (await collections.list(assembly)).collections,
    readLibrary: readLibraryCollectionOnce,
    sessionTracks: async () => session.tracks,
    createCollection: (name, tracks) =>
      change(() => collections.create({ assembly, name, ...(tracks && { tracks }) })),
    renameCollection: (id, name) => change(() => collections.rename(id, { name })),
    addTracks: (id, tracks) =>
      change(() =>
        id === undefined
          ? collections.saveTracks({ assembly, tracks })
          : collections.addTracks(id, { tracks }),
      ),
    moveTracks: (from, to, trackIds) =>
      change(() => collections.moveTracks(from, { to, trackIds })),
  };
}
