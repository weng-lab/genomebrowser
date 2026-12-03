import { z } from "zod";
import {
  addedTracksSchema,
  collectionSchema,
  collectionsErrorSchema,
  collectionsOverviewSchema,
  movedTracksSchema,
  removedTracksSchema,
  savedTrackSchema,
  type CollectionsErrorCode,
  type CreateCollectionInput,
  type SaveTracksInput,
} from "./schema";
import type { OnExisting } from "./sessionTracks";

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
 * The collections and saved-tracks routes of this app. Each request rejects with
 * `CollectionsRequestError`; aborting `signal` aborts it.
 */
export function createCollectionsClient(base = "/api") {
  async function request<A>(
    path: string,
    schema: z.ZodType<A>,
    { body, method = body === undefined ? "GET" : "POST", signal, keepalive }: RequestOptions = {},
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
        keepalive,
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
  return {
    /** The user's saved tracks and collections for an assembly. */
    list: (assembly: string, signal?: AbortSignal) =>
      request(`/collections?assembly=${encodeURIComponent(assembly)}`, collectionsOverviewSchema, {
        signal,
      }),
    saveTracks: (input: SaveTracksInput) =>
      request("/saved-tracks", z.array(savedTrackSchema), { body: input }),
    /** Delete saved tracks, from every collection and session too. With `keepalive`, the request outlives the page. */
    deleteTracks: (ids: string[], { keepalive = false } = {}) =>
      request(
        "/saved-tracks/delete",
        z.object({ ids: z.array(z.string()), sessionIds: z.array(z.string()) }),
        { body: { ids }, keepalive },
      ),
    create: (input: CreateCollectionInput) =>
      request("/collections", collectionSchema, { body: input }),
    rename: (id: string, name: string) =>
      request(collection(id), collectionSchema, { method: "PATCH", body: { name } }),
    remove: (id: string, { keepalive = false } = {}) =>
      request(collection(id), z.null(), { method: "DELETE", keepalive }),
    addTracks: (id: string, trackIds: string[]) =>
      request(`${collection(id)}/tracks`, addedTracksSchema, { body: { trackIds } }),
    removeTracks: (id: string, trackIds: string[]) =>
      request(`${collection(id)}/tracks/remove`, removedTracksSchema, { body: { trackIds } }),
    moveTracks: (id: string, to: string, trackIds: string[]) =>
      request(`${collection(id)}/tracks/move`, movedTracksSchema, { body: { to, trackIds } }),
    /** Add saved or Library tracks to a saved session, which its open tabs show. */
    addToSession: (sessionId: string, trackIds: string[], onExisting: OnExisting = "skip") =>
      request(`/sessions/${encodeURIComponent(sessionId)}/tracks`, trackAdditionSummarySchema, {
        body: { trackIds, onExisting },
      }),
  };
}

const trackAdditionSummarySchema = z.object({
  added: z.array(z.string()),
  skipped: z.array(z.string()),
  replaced: z.array(z.string()),
});

type RequestOptions = {
  body?: unknown;
  method?: string;
  signal?: AbortSignal;
  keepalive?: boolean;
};

export type CollectionsClient = ReturnType<typeof createCollectionsClient>;
