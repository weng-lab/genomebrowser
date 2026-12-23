import "server-only";
import type { CommandOutcome } from "../../../platform/commands";
import type { BrowserSnapshot } from "../../browser/snapshot";
import type { CollectionsAccountApp } from "../commands";
import { CollectionsError, type Collection } from "../schema";
import { readLibraryCollectionOnce } from "./libraryFiles";
import type { Collections } from "./collections";

/**
 * What collections commands read and change on the server for an agent: the acting user's
 * `collections` and the Library, for the assembly of `session`, the session the agent works in.
 * After each change it calls `changed`, which tells the session's open tabs; a failure to tell
 * them is logged, as the change is made. Once `signal` aborts, as when the agent cancels the
 * call, it starts no change and fails with `CANCELLED`. Library files are parsed once per server.
 * An app serves one agent call: it lists the user's collections once, and again after a change.
 */
export function createCollectionsAccountApp({
  collections,
  session,
  changed,
  signal,
}: {
  collections: Collections;
  session: BrowserSnapshot;
  changed: () => Promise<void>;
  signal?: AbortSignal;
}): CollectionsAccountApp {
  const { assembly } = session.browser;
  /** The user's collections as last listed, until a change. */
  let listed: Promise<readonly Collection[]> | undefined;

  /** The outcome of a change, with the server's refusals as failures. */
  async function change<T>(write: () => Promise<T>): Promise<CommandOutcome<T>> {
    if (signal?.aborted)
      return { ok: false, code: "CANCELLED", error: "The command was cancelled" };
    let value: T;
    try {
      value = await write();
    } catch (error) {
      if (!(error instanceof CollectionsError)) throw error;
      return { ok: false, code: error.code, error: error.message };
    } finally {
      // What was listed may no longer hold, even after a refusal.
      listed = undefined;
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
    collections: () =>
      (listed ??= collections.list(assembly).then(
        (overview) => overview.collections,
        (error: unknown) => {
          listed = undefined;
          throw error;
        },
      )),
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
    deleteCollection: (id) => change(() => collections.remove(id)),
    removeTracks: (id, trackIds) => change(() => collections.removeTracks(id, { trackIds })),
    trash: () => collections.trash(assembly),
    restore: (items) => change(() => collections.restore(items)),
  };
}
