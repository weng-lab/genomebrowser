import type { SessionSnapshot } from "../features/sessions/snapshot.ts";
import { vi } from "vitest";
import {
  accountSettingsChangeSchema,
  agentPreferencesSchema,
  type AgentRemovals,
} from "../features/account/settings";
import { maxSessionBytes } from "../features/browser/limits";
import { startingDefaultTracks } from "../features/collections/defaultTracks";
import {
  builtInNames,
  builtInSchema,
  editTracksInputSchema,
  reorderTracksInputSchema,
  type BuiltIn,
  type Collection,
  type NewTrack,
  type TrackEdit,
} from "../features/collections/schema";
import { applyTrackChange } from "../features/collections/trackChanges";
import { placeTracks } from "../features/collections/trackOrder";
import { readLibraryCollection } from "../features/collections/library";
import { searchLibrary } from "../features/collections/librarySearch";
import { sessionInputSchema, sessionUpdateSchema } from "../features/sessions/schema";
import {
  applySessionPatch,
  sessionPatchRequestSchema,
  type SessionPatch,
} from "../features/sessions/syncSchema";

type Request = {
  method: string;
  id?: string;
  body?: {
    name?: string;
    snapshot?: SessionSnapshot;
    revision?: number;
    saveId?: string;
    clientId?: string;
    patch?: SessionPatch;
  };
  bytes: number;
  /** Whether the request outlives the page. */
  keepalive?: boolean;
};
type Stored = {
  owner: string;
  name: string;
  snapshot: SessionSnapshot;
  createdAt: Date;
  updatedAt: Date;
  revision: number;
  recentSaveIds: string[];
};
type Outcome = Response | undefined | "lost";

/**
 * The `/api/sessions` and `/api/account/settings` contracts in memory, installed
 * as `fetch`: owner-scoped list, load, create, update, and delete with the same
 * status codes, error bodies, and size limit as the route handlers, and each
 * user's settings. Tests can hold or fail the next request of a method; settings
 * requests are named `settings GET` and `settings PUT`. Requests honor their
 * abort signal, including while a body is read.
 */
export function installSessionServer() {
  const stored = new Map<string, Stored>();
  const requests: Request[] = [];
  const gates: { method: string; gate: Promise<Outcome>; applyFirst?: boolean }[] = [];
  const server = {
    user: "user_alice" as string | null,
    /** Session requests, oldest first. */
    requests,
    /** Saved agent preferences by user. Users without them have none. */
    agentPreferences: new Map<string, string>(),
    /** Saved Remote Control preferences by user. Users without one have it on. */
    remoteControl: new Map<string, boolean>(),
    agentRemovals: new Map<string, AgentRemovals>(),
    /** Settings requests, oldest first: `GET`, or the preference a `PUT` saved. */
    settingsRequests: [] as (boolean | "GET")[],
    /** Saved sessions of any owner, by ID. */
    stored,
    /**
     * The signed-in user's collections, as the collections routes these tests use keep them. The
     * first listing adds the built-in ones.
     */
    collections: [] as Collection[],
    /** The user's collections but the built-in ones. */
    ownCollections: () => server.collections.filter(({ builtIn }) => builtIn === null),
    /** The titles of a built-in collection's tracks. */
    builtInTitles: (which: BuiltIn) =>
      server.collections
        .find(({ builtIn }) => builtIn === which)
        ?.tracks.map(({ entry }) => entry.base.title),
    /** Why to fail every listing of the collections, while set, as a status. */
    failCollections: undefined as number | undefined,
    /** The track edits collections were sent, a list per request, oldest first. */
    trackEdits: [] as TrackEdit[][],
    /** Why to refuse track edits, while set, as when a track is too large. */
    refuseTrackEdits: undefined as string | undefined,
    /** The user's deleted collections, in Recently deleted, with when they were deleted. */
    deletedCollections: [] as (Collection & { deletedAt: Date })[],
    /** How many Library searches to refuse next as `BUSY`, as a server running others' would. */
    busyLibrarySearches: 0,
    add(name: string, snapshot: SessionSnapshot, owner?: string): string {
      const id = crypto.randomUUID();
      const now = new Date();
      stored.set(id, {
        owner: owner ?? server.user!,
        name,
        snapshot,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        recentSaveIds: [],
      });
      return id;
    },
    /** Writes and deletions sent so far, oldest first. */
    writes: (): Request[] => requests.filter(({ method }) => method !== "GET"),
    /** Hold the next request of `method` until released or failed. */
    hold(method: string) {
      let open!: (outcome: Outcome) => void;
      gates.push({
        method,
        gate: new Promise((resolve) => {
          open = resolve;
        }),
      });
      return {
        release: () => open(undefined),
        fail: (status = 503) => open(Response.json({ message: "Unavailable" }, { status })),
        lose: () => open("lost"),
        respond: (response: Response) => open(response),
      };
    },
    /**
     * Apply the next request of `method` at once, but hold its response until released,
     * as when a write commits and its reply is delayed.
     */
    delayReply(method: string) {
      let open!: () => void;
      gates.push({
        method,
        gate: new Promise((resolve) => {
          open = () => resolve(undefined);
        }),
        applyFirst: true,
      });
      return { release: () => open() };
    },
    /**
     * Genomic files that other hosts serve, by URL, honoring byte ranges. A number answers
     * with that status instead, and `"silent"` never answers until the request is aborted.
     */
    files: new Map<string, Uint8Array | number | "silent">(),
    /** Answers agent thread requests; by default no session has a conversation yet. */
    agentThread: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      Response.json({ conversationId: null }),
    ),
    /** Answers the browser's searches, such as for genes; by default none match. */
    screenGraphql: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      Response.json({ data: { gene: [] } }),
    ),
    /** Answers command results that tabs post for remote control. */
    replies: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      Response.json({ ok: true }),
    ),
    /** Fail the next request of `method` with `status`. */
    fail(method: string, status = 503): void {
      server.hold(method).fail(status);
    },
    /** Apply the next request of `method`, then fail it as if its response were lost. */
    lose(method: string): void {
      server.hold(method).lose();
    },
  };

  function newCollection(
    name: string,
    tracks: readonly NewTrack[],
    builtIn: Collection["builtIn"] = null,
  ): Collection {
    const now = new Date();
    return {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name,
      builtIn,
      tracks: tracks.map((track) => ({ ...track, id: crypto.randomUUID() })),
      createdAt: now,
      updatedAt: now,
    };
  }

  // Listing collections, which makes the built-in ones, and creating them, adding tracks to one,
  // below its tracks or in place of them, editing and reordering tracks, and deleting collections to Recently
  // deleted, then restoring them or deleting them forever.
  function collectionsRoute(url: URL, init: RequestInit) {
    if (!server.user) return rejected("UNAUTHENTICATED", 401);
    if (url.pathname === "/api/collections" && (init.method ?? "GET") === "GET") {
      if (server.failCollections) return json({ message: "Unavailable" }, server.failCollections);
      for (const builtIn of builtInSchema.options)
        if (!server.collections.some((each) => each.builtIn === builtIn))
          server.collections = [
            ...server.collections,
            newCollection(
              builtInNames[builtIn],
              builtIn === "defaultTracks"
                ? startingDefaultTracks.hg38.map((entry) => ({ entry }))
                : [],
              builtIn,
            ),
          ];
      return json({ collections: server.collections });
    }
    if (url.pathname === "/api/collections/trash")
      return json({
        collections: server.deletedCollections.map(({ id, name, tracks, deletedAt }) => ({
          id,
          name,
          trackCount: tracks.length,
          deletedAt,
        })),
        tracks: [],
      });
    if (url.pathname.startsWith("/api/collections/trash/")) {
      const { collectionIds = [] } = JSON.parse(init.body as string) as {
        collectionIds?: string[];
      };
      const named = server.deletedCollections.filter(({ id }) => collectionIds.includes(id));
      server.deletedCollections = server.deletedCollections.filter((each) => !named.includes(each));
      if (url.pathname.endsWith("/delete")) return new Response(null, { status: 204 });
      const restored = named.map(({ deletedAt: _deletedAt, ...collection }) => collection);
      server.collections = [...server.collections, ...restored];
      return json({ collections: restored });
    }
    const deleting = /^\/api\/collections\/([^/]+)$/.exec(url.pathname)?.[1];
    if (deleting && init.method === "DELETE") {
      const collection = server.collections.find(({ id }) => id === deleting);
      if (!collection) return rejected("NOT_FOUND", 404);
      server.collections = server.collections.filter((each) => each !== collection);
      server.deletedCollections = [
        ...server.deletedCollections,
        { ...collection, deletedAt: new Date() },
      ];
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/api/collections" && init.method === "POST") {
      const { name, tracks = [] } = JSON.parse(init.body as string) as {
        name: string;
        tracks?: NewTrack[];
      };
      const created = newCollection(name, tracks);
      server.collections = [...server.collections, created];
      return json(created);
    }
    const reordering = /^\/api\/collections\/([^/]+)\/tracks\/reorder$/.exec(url.pathname)?.[1];
    if (reordering) {
      const { trackIds, to } = reorderTracksInputSchema.parse(JSON.parse(init.body as string));
      const collection = server.collections.find(({ id }) => id === reordering);
      if (!collection) return rejected("NOT_FOUND", 404);
      const ids = collection.tracks.map(({ id }) => id);
      const order = placeTracks(ids, trackIds, to);
      if (!order) return rejected("TRACK_NOT_FOUND", 404);
      const reordered = {
        ...collection,
        tracks: order.map((id) => collection.tracks[ids.indexOf(id)]),
        updatedAt: new Date(),
      };
      server.collections = server.collections.map((each) =>
        each === collection ? reordered : each,
      );
      return json(reordered);
    }
    const addingTo = /^\/api\/collections\/([^/]+)\/tracks$/.exec(url.pathname)?.[1];
    if (!addingTo) throw new Error(`Unexpected request ${url.pathname}`);
    const collection = server.collections.find(({ id }) => id === addingTo);
    if (!collection) return rejected("NOT_FOUND", 404);
    if (init.method === "PATCH") {
      const { edits } = editTracksInputSchema.parse(JSON.parse(init.body as string));
      server.trackEdits.push(edits);
      const refused = server.refuseTrackEdits;
      if (refused) return json({ code: "LIMIT", message: refused }, 409);
      const changes = new Map(edits.map(({ trackId, change }) => [trackId, change]));
      const edited = {
        ...collection,
        tracks: collection.tracks.map((track) => {
          const change = changes.get(track.id);
          return change ? { ...track, entry: applyTrackChange(track.entry, change) } : track;
        }),
        updatedAt: new Date(),
      };
      server.collections = server.collections.map((each) => (each === collection ? edited : each));
      return json(edited);
    }
    const { tracks } = JSON.parse(init.body as string) as { tracks: NewTrack[] };
    const added = tracks.map((track) => ({ ...track, id: crypto.randomUUID() }));
    const replacing = init.method === "PUT";
    const changed = {
      ...collection,
      tracks: [...(replacing ? [] : collection.tracks), ...added],
      updatedAt: new Date(),
    };
    server.collections = server.collections.map((each) => (each === collection ? changed : each));
    return json({
      collection: changed,
      added: added.map(({ id }) => id),
      ...(replacing && { replaced: collection.tracks.map(({ id }) => id) }),
    });
  }

  function json(body: unknown, status = 200) {
    return Response.json(body, { status });
  }
  function rejected(code: string, status: number) {
    return json({ code, message: code }, status);
  }
  function metadata(id: string, { name, createdAt, updatedAt, revision, snapshot }: Stored) {
    return {
      id,
      name,
      createdAt,
      updatedAt,
      revision,
      assembly: snapshot.browser.assembly,
      trackCount: snapshot.tracks.length,
    };
  }

  function handleSettings(method: string, body: unknown) {
    const owner = server.user;
    if (!owner) return rejected("UNAUTHENTICATED", 401);
    if (method === "PUT") {
      const input = accountSettingsChangeSchema.safeParse(body);
      if (!input.success) return rejected("INVALID_INPUT", 400);
      const { remoteControl, agentRemovals } = input.data;
      if (remoteControl !== undefined) server.remoteControl.set(owner, remoteControl);
      if (agentRemovals !== undefined) server.agentRemovals.set(owner, agentRemovals);
    }
    return json({
      remoteControl: server.remoteControl.get(owner) ?? true,
      agentRemovals: server.agentRemovals.get(owner) ?? "ask",
    });
  }

  function handle({ method, id, body, bytes }: Request) {
    const owner = server.user;
    if (!owner) return rejected("UNAUTHENTICATED", 401);
    if (bytes > maxSessionBytes) return rejected("INVALID_INPUT", 400);
    if (!id && method === "GET") {
      return json(
        [...stored]
          .filter(([, session]) => session.owner === owner)
          .map(([id, session]) => metadata(id, session))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    }
    if (!id && method === "POST") {
      const input = sessionInputSchema.safeParse(body);
      if (!input.success) return rejected("INVALID_INPUT", 400);
      const id = server.add(input.data.name, input.data.snapshot, owner);
      return json(metadata(id, stored.get(id)!));
    }
    const session = id ? stored.get(id) : undefined;
    if (!id || !session || session.owner !== owner) return rejected("NOT_FOUND", 404);
    if (method === "GET") return json({ ...metadata(id, session), snapshot: session.snapshot });
    if (method === "DELETE") {
      stored.delete(id);
      return new Response(null, { status: 204 });
    }
    if (method === "PATCH") {
      const parsed = sessionPatchRequestSchema.safeParse(body);
      if (!parsed.success) return rejected("INVALID_INPUT", 400);
      const { saveId, patch } = parsed.data;
      if (session.recentSaveIds.includes(saveId))
        return json({ ...metadata(id, session), snapshot: session.snapshot });
      let next: { name: string; snapshot: SessionSnapshot };
      try {
        next = applySessionPatch({ name: session.name, snapshot: session.snapshot }, patch);
      } catch {
        return rejected("INVALID_INPUT", 400);
      }
      if (new TextEncoder().encode(JSON.stringify(next)).byteLength > maxSessionBytes) {
        return rejected("INVALID_INPUT", 400);
      }
      Object.assign(session, {
        ...next,
        revision: session.revision + 1,
        recentSaveIds: [...session.recentSaveIds, saveId].slice(-128),
        updatedAt: new Date(),
      });
      return json({ ...metadata(id, session), snapshot: session.snapshot });
    }
    const parsed = sessionUpdateSchema.safeParse(body);
    if (!parsed.success) return rejected("INVALID_INPUT", 400);
    const { revision, saveId, ...input } = parsed.data;
    if (session.recentSaveIds.at(-1) === saveId && session.revision === revision + 1)
      return json(metadata(id, session));
    if (input.snapshot.browser.assembly !== session.snapshot.browser.assembly)
      return rejected("ASSEMBLY_CHANGED", 409);
    if (session.revision !== revision) return rejected("CONFLICT", 409);
    Object.assign(session, {
      ...input,
      revision: revision + 1,
      recentSaveIds: [...session.recentSaveIds, saveId].slice(-128),
      updatedAt: new Date(),
    });
    return json(metadata(id, session));
  }

  async function serveFile(file: Uint8Array | number | "silent", init: RequestInit) {
    const signal = init.signal ?? undefined;
    signal?.throwIfAborted();
    if (file === "silent")
      return new Promise<never>((_, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason));
      });
    if (typeof file === "number") return new Response(null, { status: file });
    const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get("Range") ?? "");
    if (!range) return new Response(file.slice(), { status: 200 });
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), file.length - 1);
    return new Response(file.slice(start, end + 1), {
      status: 206,
      headers: { "Content-Range": `bytes ${start}-${end}/${file.length}` },
    });
  }

  async function fetch(input: string, init: RequestInit = {}) {
    const file = server.files.get(input);
    if (file !== undefined) return serveFile(file, init);
    const url = new URL(input, "http://localhost");
    if (/^\/api\/sessions\/[^/]+\/commands$/.test(url.pathname)) return server.replies(input, init);
    if (url.pathname === "/api/screen-graphql") return server.screenGraphql(input, init);
    if (/^\/api\/sessions\/[^/]+\/agent-thread$/.test(url.pathname))
      return server.agentThread(input, init);
    if (url.pathname === "/api/account/agent-preferences") {
      const owner = server.user;
      if (!owner) return rejected("UNAUTHENTICATED", 401);
      if (init.method === "PUT") {
        if (typeof init.body !== "string") throw new Error("Expected a JSON preferences body");
        const input = agentPreferencesSchema.safeParse(JSON.parse(init.body));
        if (!input.success) return rejected("INVALID_INPUT", 400);
        server.agentPreferences.set(owner, input.data.text.trim());
      }
      return json({ text: server.agentPreferences.get(owner) ?? "" });
    }
    if (url.pathname.startsWith("/api/collections")) return collectionsRoute(url, init);
    // The Library is open to everyone; its search reads the real Library files.
    if (url.pathname === "/api/library/search" && server.busyLibrarySearches > 0) {
      server.busyLibrarySearches -= 1;
      return json(
        { code: "BUSY", message: "The Library is busy with other searches. Try again." },
        429,
      );
    }
    if (url.pathname === "/api/library/search")
      return json(
        await searchLibrary(
          url.searchParams.get("assembly") ?? "",
          url.searchParams.get("query") ?? "",
          readLibraryCollection,
        ),
      );
    const settings = url.pathname === "/api/account/settings";
    if (!settings && !url.pathname.startsWith("/api/sessions"))
      throw new Error(`Unexpected request ${input}`);
    if (init.body !== undefined && init.body !== null && typeof init.body !== "string") {
      throw new Error(`Expected string request body for ${input}`);
    }
    const rawBody = init.body ?? undefined;
    const request: Request = {
      method: `${settings ? "settings " : ""}${init.method ?? "GET"}`,
      id: url.pathname.split("/")[3],
      body: rawBody ? JSON.parse(rawBody) : undefined,
      bytes: rawBody ? new TextEncoder().encode(rawBody).byteLength : 0,
      keepalive: init.keepalive,
    };
    if (settings)
      server.settingsRequests.push(
        (request.body as { remoteControl?: boolean } | undefined)?.remoteControl ?? "GET",
      );
    else requests.push(request);
    const signal = init.signal ?? undefined;
    const aborted = new Promise<never>((_, reject) => {
      if (signal?.aborted) reject(signal.reason);
      signal?.addEventListener("abort", () => reject(signal.reason));
    });
    // Only a gated request waits on it. A caller may abort a request that already finished, as
    // a component does when it unmounts, which real `fetch` ignores.
    aborted.catch(() => {});
    const index = gates.findIndex((gate) => gate.method === request.method);
    const gate = index < 0 ? undefined : gates.splice(index, 1)[0];
    const respond = () =>
      settings ? handleSettings(init.method ?? "GET", request.body) : handle(request);
    if (gate?.applyFirst) {
      const response = respond();
      await Promise.race([gate.gate, aborted]);
      return response;
    }
    const gated = gate ? await Promise.race([gate.gate, aborted]) : undefined;
    if (gated !== "lost") return gated ?? respond();
    respond();
    throw new TypeError("Failed to fetch");
  }

  vi.stubGlobal("fetch", vi.fn(fetch));
  return server;
}

export type SessionServer = ReturnType<typeof installSessionServer>;
