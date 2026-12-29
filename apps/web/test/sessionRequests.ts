import { vi } from "vitest";
import { maxSessionBytes } from "../features/browser/limits";
import { sessionInputSchema, sessionUpdateSchema } from "../features/sessions/schema";
import type { SessionSnapshot } from "../features/sessions/snapshot";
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
 * Control the timing of session requests in the client lifecycle and sync tests. A
 * gate can delay delivery, lose a reply after commit or reject a write. The route
 * and database tests cover the server side of the contract.
 */
export function controlSessionRequests() {
  const stored = new Map<string, Stored>();
  const requests: Request[] = [];
  const gates: { method: string; gate: Promise<Outcome>; applyFirst?: boolean }[] = [];
  const server = {
    user: "user_alice" as string | null,
    /** Session requests, oldest first. */
    requests,
    /** Saved sessions of any owner, by ID. */
    stored,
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
    /** Fail the next request of `method` with `status`. */
    fail(method: string, status = 503): void {
      server.hold(method).fail(status);
    },
    /** Apply the next request of `method`, then fail it as if its response were lost. */
    lose(method: string): void {
      server.hold(method).lose();
    },
  };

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

  async function fetch(input: string, init: RequestInit = {}) {
    const url = new URL(input, "http://localhost");
    if (!/^\/api\/sessions(?:\/[^/]+)?$/.test(url.pathname))
      throw new Error(`Unexpected request ${input}`);
    if (init.body !== undefined && init.body !== null && typeof init.body !== "string") {
      throw new Error(`Expected string request body for ${input}`);
    }
    const rawBody = init.body ?? undefined;
    const request: Request = {
      method: init.method ?? "GET",
      id: url.pathname.split("/")[3],
      body: rawBody ? JSON.parse(rawBody) : undefined,
      bytes: rawBody ? new TextEncoder().encode(rawBody).byteLength : 0,
      keepalive: init.keepalive,
    };
    requests.push(request);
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
    const respond = () => handle(request);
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

export type SessionRequests = ReturnType<typeof controlSessionRequests>;
