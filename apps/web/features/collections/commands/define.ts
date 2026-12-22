import { z } from "zod";
import {
  defineAccountCommand as defineGenericAccountCommand,
  defineStateCommand as defineGenericStateCommand,
  type AccountCommand as GenericAccountCommand,
  type CommandOutcome,
  type StateCommand as GenericStateCommand,
} from "../../../platform/commands";
import type { BrowserSnapshot } from "../../browser/snapshot";
import type { LibraryContents } from "../library";
import {
  builtInNames,
  builtInSchema,
  collectionNameSchema,
  type AddedTracks,
  type Collection,
  type MovedTracks,
  type NewTrack,
  type RemovedTracks,
  type Restored,
  type TrackEntry,
  type Trash,
} from "../schema";

/**
 * What a collections command reads and changes on the server: the collections of the assembly
 * of the session the agent works in, the user's and the Library's, and that session's tracks.
 */
export type CollectionsAccountApp = {
  /** The session's assembly. The commands see only its collections. */
  assembly: string;
  /**
   * The user's collections for the assembly, with their tracks. Listed once for a command until
   * it changes them, so reading them again costs nothing.
   */
  collections(): Promise<readonly Collection[]>;
  /** A Library collection's tracks. Rejects for an ID the Library doesn't list. */
  readLibrary(id: string): Promise<LibraryContents>;
  /** The session's tracks, as it last saved them. */
  sessionTracks(): Promise<BrowserSnapshot["tracks"]>;
  /**
   * Changes to the user's collections, as the Collections page makes them. Each tells the
   * session's open tabs once it succeeds, so they show the change, and fails as the server
   * refuses it, such as for a limit or a collection the user doesn't have. Once the agent's
   * call is cancelled, none starts; each fails with `CANCELLED`.
   */
  createCollection(name: string, tracks?: NewTrack[]): Promise<CommandOutcome<Collection>>;
  renameCollection(id: string, name: string): Promise<CommandOutcome<Collection>>;
  /** Add to the end of a collection. */
  addTracks(id: string, tracks: NewTrack[]): Promise<CommandOutcome<AddedTracks>>;
  moveTracks(from: string, to: string, trackIds: string[]): Promise<CommandOutcome<MovedTracks>>;
  /** Move a collection, with its tracks, to Recently deleted. */
  deleteCollection(id: string): Promise<CommandOutcome<void>>;
  /** Move tracks of a collection to Recently deleted. */
  removeTracks(id: string, trackIds: string[]): Promise<CommandOutcome<RemovedTracks>>;
  /** What the user deleted for the assembly and can still restore. */
  trash(): Promise<Trash>;
  /** Bring deleted collections and tracks back where they were. */
  restore(items: {
    collectionIds: string[];
    trackIds: string[];
  }): Promise<CommandOutcome<Restored>>;
};

/** A collection or Library track an agent named, as `read` found it, ready to add. */
export type NamedTrack = {
  id: string;
  entry: TrackEntry;
  library: boolean;
  /** The collection that holds it. */
  collection: { id: string; name: string };
};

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

/** Where tracks a command saves go: a collection of the user's, a new one, or My custom tracks. */
export const destinationParams = {
  collectionId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The ID of one of the user's collections from list_collections. Omit it, and newCollectionName, to use My custom tracks. Library collections can't be changed.",
    ),
  newCollectionName: collectionNameSchema
    .optional()
    .describe(
      "Make a new collection of this name for the tracks instead. Names need not be unique.",
    ),
};

/** Which built-in collection a result's collection is, absent for others. */
export const builtInResult = builtInSchema
  .optional()
  .describe(
    "Set for the collections every user has, which can't be renamed or deleted: customTracks is My custom tracks, which gets the tracks saved without naming a collection; defaultTracks is Default tracks, whose tracks new sessions start with.",
  );

/** A collection as a command's result describes it. */
export const collectionSummarySchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  trackCount: z.number().int(),
  builtIn: builtInResult,
});

export const collectionSummary = ({ id, name, tracks, builtIn }: Collection) => ({
  id,
  name,
  trackCount: tracks.length,
  ...(builtIn && { builtIn }),
});

/**
 * Save `tracks` where `destination` says, in order: to a new collection, to the user's collection
 * it names, or to My custom tracks. Resolves the collection after the save and the IDs of the new
 * tracks, in order.
 */
export async function saveTo(
  app: CollectionsAccountApp,
  { collectionId, newCollectionName }: { collectionId?: string; newCollectionName?: string },
  tracks: NewTrack[],
): Promise<CommandOutcome<{ collection: Collection; added: string[] }>> {
  if (collectionId !== undefined && newCollectionName !== undefined)
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: "Give collectionId or newCollectionName, not both.",
    };
  if (newCollectionName !== undefined) {
    const created = await app.createCollection(newCollectionName, tracks);
    if (!created.ok) return created;
    return {
      ok: true,
      value: { collection: created.value, added: created.value.tracks.map(({ id }) => id) },
    };
  }
  const target =
    collectionId === undefined ? await customTracks(app) : await userCollection(app, collectionId);
  if (!target.ok) return target;
  return app.addTracks(target.value.id, tracks);
}

/** My custom tracks, which every user has for an assembly the app supports. */
async function customTracks(app: CollectionsAccountApp): Promise<CommandOutcome<Collection>> {
  const found = (await app.collections()).find(({ builtIn }) => builtIn === "customTracks");
  if (found) return { ok: true, value: found };
  return {
    ok: false,
    code: "NOT_FOUND",
    error: `There is no ${builtInNames.customTracks} collection for ${app.assembly}. Give collectionId or newCollectionName.`,
  };
}

/**
 * The user's collection `id` names, of the session's assembly. Fails naming what the ID is
 * instead: a Library collection, which can't change, or nothing the user has.
 */
export async function userCollection(
  app: CollectionsAccountApp,
  id: string,
): Promise<CommandOutcome<Collection>> {
  const found = (await app.collections()).find((collection) => collection.id === id);
  if (found) return { ok: true, value: found };
  return {
    ok: false,
    code: "NOT_FOUND",
    error: `No ${app.assembly} collection of the user's has the ID ${id}. Use the ID of one of the user's collections from list_collections; Library collections can't be changed.`,
  };
}
