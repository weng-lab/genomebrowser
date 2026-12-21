import type { z } from "zod";
import {
  defineAccountCommand as defineGenericAccountCommand,
  defineStateCommand as defineGenericStateCommand,
  type AccountCommand as GenericAccountCommand,
  type StateCommand as GenericStateCommand,
} from "../../../platform/commands";
import type { BrowserSnapshot } from "../../browser/snapshot";
import type { LibraryContents } from "../library";
import type { Collection, TrackEntry } from "../schema";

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

/** A collection or Library track an agent named, as `read` found it, ready to add. */
export type NamedTrack = { id: string; entry: TrackEntry; library: boolean };

export function defineAccountCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericAccountCommand<CollectionsAccountApp, Params, Result>, "target">,
): GenericAccountCommand<CollectionsAccountApp, Params, Result> {
  return defineGenericAccountCommand(command);
}

/**
 * A state command that first reads tracks from the account's collections or the Library, then
 * changes the session with them on the server, with or without a tab open.
 */
export function defineSessionCommand<Params extends z.ZodObject, Result extends z.ZodObject, Read>(
  command: Omit<
    GenericStateCommand<BrowserSnapshot, Params, Result, CollectionsAccountApp, Read>,
    "target"
  >,
): GenericStateCommand<BrowserSnapshot, Params, Result, CollectionsAccountApp, Read> {
  return defineGenericStateCommand(command);
}
