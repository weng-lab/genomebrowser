import type { z } from "zod";
import {
  defineAccountCommand as defineGenericAccountCommand,
  defineBrowserCommand as defineGenericBrowserCommand,
  type AccountCommand as GenericAccountCommand,
  type BrowserCommand as GenericBrowserCommand,
  type CommandFailure,
} from "../../../platform/commands";
import type { LibraryContents } from "../library";
import type { Collection } from "../schema";

/**
 * What a collections command reads on the server: the collections of the assembly of the session
 * the agent works in, the user's and the Library's.
 */
export type CollectionsAccountApp = {
  /** The session's assembly. The commands see only its collections. */
  assembly: string;
  /** The user's collections for the assembly, with their tracks. */
  collections(): Promise<readonly Collection[]>;
  /** A Library collection's tracks. Rejects for an ID the Library doesn't list. */
  readLibrary(id: string): Promise<LibraryContents>;
};

/** A track an agent asked to add, as the session took it or skipped it. */
export type AddedCollectionTrack = { id: string; title: string; type: string };

/** What adding collection tracks did: the session's new tracks, and the tracks it already showed. */
export type AddCollectionTracksOutcome =
  | {
      ok: true;
      /** The session's tracks added, with their session IDs, in order. */
      added: AddedCollectionTrack[];
      /**
       * The collection tracks not added, with their own IDs, as the session already showed their
       * files or an earlier track of the batch shows the same file.
       */
      skipped: AddedCollectionTrack[];
    }
  | CommandFailure;

/** What a collections command acts on in the browser tab: the open session's tracks. */
export type CollectionsTabApp = {
  /**
   * Add collection and Library tracks, named by their IDs, below the session's own, in order, as
   * the Collections page adds them: each whose file the session doesn't show yet, once, all or
   * none, and every track of a Library collection marked `addsAsTrackSet` in a track set of its
   * own, whatever else comes with them.
   */
  addCollectionTracks(
    trackIds: readonly string[],
    signal: AbortSignal,
  ): Promise<AddCollectionTracksOutcome>;
};

export function defineAccountCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericAccountCommand<CollectionsAccountApp, Params, Result>, "target">,
): GenericAccountCommand<CollectionsAccountApp, Params, Result> {
  return defineGenericAccountCommand(command);
}

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericBrowserCommand<CollectionsTabApp, Params, Result>, "target">,
): GenericBrowserCommand<CollectionsTabApp, Params, Result> {
  return defineGenericBrowserCommand(command);
}
