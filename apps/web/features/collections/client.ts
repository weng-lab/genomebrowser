import { z } from "zod";
import { librarySearchSchema } from "./librarySearch";
import {
  addedTracksSchema,
  collectionSchema,
  collectionsErrorSchema,
  collectionsOverviewSchema,
  emptiedTrashSchema,
  movedTracksSchema,
  removedTracksSchema,
  replacedTracksSchema,
  restoredSchema,
  trashSchema,
  type CollectionsErrorCode,
  type CreateCollectionInput,
  type NewTrack,
  type TrackEdit,
  type TrackPlace,
  type TrashItemsInput,
  type UndoReplaceInput,
} from "./schema";

/**
 * A failed collections request. `UNAVAILABLE` covers network failures, server errors, and
 * unexpected responses; retrying may succeed. Every other code is final.
 */
export class CollectionsRequestError extends Error {
  constructor(
    readonly code: CollectionsErrorCode | "UNAVAILABLE",
    message: string,
  ) {
    super(message);
    this.name = "CollectionsRequestError";
  }
}

const unavailable = () =>
  new CollectionsRequestError("UNAVAILABLE", "Collections are unavailable. Try again.");

/**
 * The collections routes of this app. Each request rejects with `CollectionsRequestError`;
 * aborting `signal` aborts it.
 */
export function createCollectionsClient(base = "/api") {
  async function request<A>(
    path: string,
    schema: z.ZodType<A>,
    { body, method = body === undefined ? "GET" : "POST", signal }: RequestOptions = {},
  ): Promise<A> {
    let response: Response;
    let parsed: unknown;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        cache: "no-store",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
      parsed = response.status === 204 ? null : await response.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      throw unavailable();
    }
    if (!response.ok) {
      const rejected = collectionsErrorSchema.safeParse(parsed);
      throw rejected.success && response.status < 500
        ? new CollectionsRequestError(rejected.data.code, rejected.data.message)
        : unavailable();
    }
    const result = schema.safeParse(parsed);
    if (!result.success) throw unavailable();
    return result.data;
  }

  const collection = (id: string) => `/collections/${encodeURIComponent(id)}`;
  const trash = (assembly: string) => `/collections/trash?assembly=${encodeURIComponent(assembly)}`;
  return {
    /** The user's collections for an assembly, with their tracks. */
    list: (assembly: string, signal?: AbortSignal) =>
      request(`/collections?assembly=${encodeURIComponent(assembly)}`, collectionsOverviewSchema, {
        signal,
      }),
    assemblyOf: (id: string, signal: AbortSignal) =>
      request(collection(id), z.object({ assembly: z.string() }), { signal }),
    create: (input: CreateCollectionInput) =>
      request("/collections", collectionSchema, { body: input }),
    rename: (id: string, name: string) =>
      request(collection(id), collectionSchema, { method: "PATCH", body: { name } }),
    /** Move a collection to Recently deleted. */
    remove: (id: string) => request(collection(id), z.null(), { method: "DELETE" }),
    addTracks: (id: string, tracks: NewTrack[]) =>
      request(`${collection(id)}/tracks`, addedTracksSchema, { body: { tracks } }),
    /** Add tracks in place of those a collection holds, which go to Recently deleted. */
    replaceTracks: (id: string, tracks: NewTrack[]) =>
      request(`${collection(id)}/tracks`, replacedTracksSchema, {
        method: "PUT",
        body: { tracks },
      }),
    /** Take back a replacement, all of it or, when the old tracks don't fit, none. */
    undoReplace: (id: string, { added, replaced }: UndoReplaceInput) =>
      request(`${collection(id)}/tracks/undo-replace`, collectionSchema, {
        body: { added, replaced },
      }),
    /** Change fields of tracks, all of them or, when one is refused, none. */
    editTracks: (id: string, edits: TrackEdit[]) =>
      request(`${collection(id)}/tracks`, collectionSchema, { method: "PATCH", body: { edits } }),
    /** Put tracks together at a place in the collection's order. */
    reorderTracks: (id: string, trackIds: readonly string[], to: TrackPlace) =>
      request(`${collection(id)}/tracks/reorder`, collectionSchema, { body: { trackIds, to } }),
    /** Move tracks to Recently deleted, or delete them for good with `permanently`. */
    removeTracks: (id: string, trackIds: string[], { permanently = false } = {}) =>
      request(`${collection(id)}/tracks/remove`, removedTracksSchema, {
        body: { trackIds, ...(permanently && { permanently }) },
      }),
    copyTracks: (id: string, to: string, trackIds: string[]) =>
      request(`${collection(id)}/tracks/copy`, addedTracksSchema, { body: { to, trackIds } }),
    moveTracks: (id: string, to: string, trackIds: string[]) =>
      request(`${collection(id)}/tracks/move`, movedTracksSchema, { body: { to, trackIds } }),
    /** What the user deleted for an assembly and can still restore. */
    trash: (assembly: string) => request(trash(assembly), trashSchema),
    /** Delete for good everything the user deleted for an assembly. */
    emptyTrash: (assembly: string) =>
      request(trash(assembly), emptiedTrashSchema, { method: "DELETE" }),
    restore: (items: TrashItemsInput) =>
      request("/collections/trash/restore", restoredSchema, { body: items }),
    deleteForever: (items: TrashItemsInput) =>
      request("/collections/trash/delete", z.null(), { body: items }),
    /** What a search finds in the Library's collections for an assembly. */
    searchLibrary: (assembly: string, query: string, signal?: AbortSignal) =>
      request(
        `/library/search?assembly=${encodeURIComponent(assembly)}&query=${encodeURIComponent(query)}`,
        librarySearchSchema,
        { signal },
      ),
  };
}

type RequestOptions = {
  body?: unknown;
  method?: string;
  signal?: AbortSignal;
};

export type CollectionsClient = ReturnType<typeof createCollectionsClient>;
