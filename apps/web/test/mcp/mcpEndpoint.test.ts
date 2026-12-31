import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, it, vi } from "vitest";
import { controlCommands } from "../../features/mcp/commands";
import type { AgentAccount } from "../../features/mcp/server/access";
import { browserCommands } from "../../features/browser/commands";
import {
  collectionCommands,
  type CollectionsAccountApp,
} from "../../features/collections/commands";
import { createMcpEndpoint } from "../../features/mcp/server/mcp";
import { createStores } from "../../features/browser/assemblies";
import type { SessionService } from "../../features/sessions/server/service";
import { snapshot } from "../../features/sessions/storeSnapshot";
import type { SavedSession } from "../../features/sessions/schema";

const commands = [...browserCommands, ...controlCommands, ...collectionCommands] as const;
const notReached = () => Promise.reject(new Error("Not reached"));
/** An account app's changes, which these tools never make. */
const noChanges = {
  sessionTracks: notReached,
  createCollection: notReached,
  renameCollection: notReached,
  addTracks: notReached,
  moveTracks: notReached,
  deleteCollection: notReached,
  removeTracks: notReached,
  trash: notReached,
  restore: notReached,
};

type Dependencies = Parameters<typeof createMcpEndpoint<CollectionsAccountApp>>[0];

// The endpoint resolves the account, session service, and relay only for a tool call,
// so missing configuration fails that call as UNAVAILABLE instead of every MCP request.
async function connect(
  dependencies: Omit<Dependencies, "commands" | "accountApp"> &
    Partial<Pick<Dependencies, "accountApp">>,
) {
  const endpoint = createMcpEndpoint({ commands, accountApp: notReached, ...dependencies });
  const client = new Client({ name: "test-agent", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
      fetch: (url, init) => endpoint.fetch(new Request(url, init)),
    }),
  );
  return client;
}

const allowed: AgentAccount = {
  sessions: { authorize: async () => {} } as unknown as AgentAccount["sessions"],
  settings: { get: async () => ({ remoteControl: true, agentRemovals: "ask" }) },
};
const sessionId = crypto.randomUUID();
const stateCall = {
  name: "set_region",
  arguments: {
    sessionId,
    region: { chromosome: "chr1", start: 0, end: 10 },
  },
};
const browserCall = {
  name: "export_image",
  arguments: {
    sessionId: crypto.randomUUID(),
    format: "svg",
  },
};

it("lists tools and reports an unavailable relay or account store per call", async () => {
  const withoutRelay = await connect({
    authenticate: async () => ({ userId: "user_alice", agent: "external" as const }),
    account: async () => allowed,
    relay: () => {
      throw new Error("REDIS_URL must be set for agent commands");
    },
    sessionService: () => Promise.reject(new Error("Not reached")),
  });
  expect((await withoutRelay.listTools()).tools.map(({ name }) => name)).toEqual(
    commands.map(({ name }) => name),
  );
  expect(await withoutRelay.callTool(browserCall)).toMatchObject({
    isError: true,
    content: [{ text: "UNAVAILABLE: Remote control is unavailable" }],
  });
  await withoutRelay.close();

  const withoutDatabase = await connect({
    authenticate: async () => ({ userId: "user_alice", agent: "external" as const }),
    account: () => Promise.reject(new Error("Database unavailable")),
    relay: () => {
      throw new Error("Not reached");
    },
    sessionService: () => Promise.reject(new Error("Database unavailable")),
  });
  expect(await withoutDatabase.callTool(stateCall)).toMatchObject({
    isError: true,
    content: [{ text: "UNAVAILABLE: Remote control is unavailable" }],
  });
  await withoutDatabase.close();
});

it("refuses tool calls targeting another session when the credential is session-scoped", async () => {
  const otherSession = crypto.randomUUID();
  const scoped = await connect({
    authenticate: async () => ({
      userId: "user_alice",
      sessionId: otherSession,
      agent: "panel" as const,
    }),
    account: async () => {
      throw new Error("Should not authorize another session");
    },
    relay: () => {
      throw new Error("Should not reach the relay");
    },
    sessionService: () => Promise.reject(new Error("Should not reach the session service")),
  });
  expect(await scoped.callTool(stateCall)).toMatchObject({
    isError: true,
    content: [{ text: "FORBIDDEN: This credential is scoped to another session" }],
  });
  await scoped.close();
});

it("reports authentication outages as 503", async () => {
  const endpoint = createMcpEndpoint({
    commands,
    accountApp: notReached,
    authenticate: () => Promise.reject(new Error("Redis unavailable")),
    account: async () => allowed,
    relay: () => {
      throw new Error("Not reached");
    },
    sessionService: () => Promise.reject(new Error("Not reached")),
  });
  const response = await endpoint.fetch(
    new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }),
  );
  expect(response.status).toBe(503);
  await endpoint.close();
});

const listCall = (session: string) => ({
  name: "list_collections",
  arguments: { sessionId: session },
});

it("runs account tools on the server for the session they name, without a tab", async () => {
  const accountApp = vi.fn<Dependencies["accountApp"]>(async () => ({
    assembly: "mm10",
    collections: async () => [],
    readLibrary: notReached,
    ...noChanges,
  }));
  const client = await connect({
    authenticate: async () => ({ userId: "user_alice", agent: "external" as const }),
    account: async () => allowed,
    relay: () => {
      throw new Error("Account tools need no tab");
    },
    sessionService: () => Promise.reject(new Error("Account tools need no session service")),
    accountApp,
  });
  expect(await client.callTool(listCall(sessionId))).toMatchObject({
    structuredContent: {
      assembly: "mm10",
      collections: [
        { id: "gencode-genes-mm10", name: "GENCODE", source: "library", trackCount: 2 },
        {
          id: "encode4RegMarkH3k27ac-mm10",
          name: "Layered ENCODE4 H3K27ac",
          source: "library",
          trackCount: 1,
        },
        { id: "cons60way", name: "Conservation", source: "library", trackCount: 2 },
      ],
    },
  });
  expect(accountApp).toHaveBeenCalledExactlyOnceWith(
    "user_alice",
    sessionId,
    expect.any(AbortSignal),
  );
  await client.close();
});

it("adds collection tracks to the saved session on the server, reading the account first, without a tab", async () => {
  const entry = {
    type: "bigwig",
    base: { title: "Liver H3K27ac", display: "full", height: 50, color: "#06da93" },
    config: { url: "https://data.example.test/liver-h3k27ac.bigWig" },
  };
  const trackId = crypto.randomUUID();
  const accountApp = vi.fn<Dependencies["accountApp"]>(async () => ({
    assembly: "hg38",
    collections: async () => [
      {
        id: crypto.randomUUID(),
        assembly: "hg38",
        name: "Liver work",
        builtIn: null,
        tracks: [{ id: trackId, entry }],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    readLibrary: notReached,
    ...noChanges,
  }));
  let saved = {
    name: "Session",
    snapshot: snapshot(createStores("hg38")!),
    revision: 1,
  } as SavedSession;
  const service = {
    mutate: vi.fn<SessionService["mutate"]>(async (_id, apply) => {
      const result = apply(saved);
      if (!result.ok) return result;
      saved = { ...saved, snapshot: result.snapshot, revision: 2 };
      return { ok: true, session: saved, value: result.value };
    }),
  };
  const client = await connect({
    authenticate: async () => ({ userId: "user_alice", agent: "external" as const }),
    account: async () => allowed,
    relay: () => {
      throw new Error("Adding collection tracks needs no tab");
    },
    sessionService: async () => service as unknown as SessionService,
    accountApp,
  });

  expect(
    await client.callTool({
      name: "add_collection_tracks",
      arguments: { sessionId, trackIds: [trackId] },
    }),
  ).toMatchObject({
    structuredContent: {
      added: [{ id: expect.any(String), title: "Liver H3K27ac", type: "bigwig" }],
      skipped: [],
    },
  });
  expect(accountApp).toHaveBeenCalledExactlyOnceWith(
    "user_alice",
    sessionId,
    expect.any(AbortSignal),
  );
  expect(service.mutate).toHaveBeenCalledOnce();
  expect(saved.snapshot.tracks.at(-1)).toMatchObject({ base: { title: "Liver H3K27ac" } });
  await client.close();
});

it("authorizes account tools as it does every other tool", async () => {
  const accountApp = vi.fn<Dependencies["accountApp"]>(notReached);
  const scoped = await connect({
    authenticate: async () => ({
      userId: "user_alice",
      sessionId: crypto.randomUUID(),
      agent: "panel" as const,
    }),
    account: async () => allowed,
    relay: () => {
      throw new Error("Not reached");
    },
    sessionService: notReached,
    accountApp,
  });
  expect(await scoped.callTool(listCall(sessionId))).toMatchObject({
    isError: true,
    content: [{ text: "FORBIDDEN: This credential is scoped to another session" }],
  });
  await scoped.close();

  const disabled = await connect({
    authenticate: async () => ({ userId: "user_alice", agent: "external" as const }),
    account: async () => ({
      ...allowed,
      settings: { get: async () => ({ remoteControl: false, agentRemovals: "ask" }) },
    }),
    relay: () => {
      throw new Error("Not reached");
    },
    sessionService: notReached,
    accountApp,
  });
  expect(await disabled.callTool(listCall(sessionId))).toMatchObject({
    isError: true,
    content: [{ text: "REMOTE_CONTROL_DISABLED: Remote control is turned off for this account" }],
  });
  await disabled.close();
  expect(accountApp).not.toHaveBeenCalled();
});

it("marks removals destructive and runs them only as the account's Agent removals setting says", async () => {
  const collection = {
    id: crypto.randomUUID(),
    assembly: "hg38",
    name: "Old work",
    builtIn: null,
    tracks: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const deleteCollection = vi.fn<CollectionsAccountApp["deleteCollection"]>(async () => ({
    ok: true,
    value: undefined,
  }));
  const deleteCall = {
    name: "delete_collections",
    arguments: { sessionId, collectionIds: [collection.id] },
  };
  async function attempt(
    agentRemovals: "ask" | "allow" | "never",
    caller: { agent: "panel" | "external"; approvedBy?: string },
  ) {
    deleteCollection.mockClear();
    const client = await connect({
      authenticate: async () => ({ userId: "user_alice", ...caller }),
      account: async () => ({
        ...allowed,
        settings: { get: async () => ({ remoteControl: true, agentRemovals }) },
      }),
      relay: () => {
        throw new Error("Not reached");
      },
      sessionService: notReached,
      accountApp: async () => ({
        assembly: "hg38",
        collections: async () => [collection],
        readLibrary: notReached,
        ...noChanges,
        deleteCollection,
      }),
    });
    const result = await client.callTool(deleteCall);
    const { tools } = await client.listTools();
    await client.close();
    return {
      text: (result.content as { text: string }[])[0].text,
      ran: deleteCollection.mock.calls.length > 0,
      tools,
    };
  }

  const { tools } = await attempt("allow", { agent: "external" });
  const destructive = tools
    .filter(({ annotations }) => annotations?.destructiveHint)
    .map(({ name }) => name);
  expect(destructive).toEqual(["remove_tracks", "remove_collection_tracks", "delete_collections"]);

  expect(await attempt("allow", { agent: "external" })).toMatchObject({ ran: true });
  expect(await attempt("allow", { agent: "panel" })).toMatchObject({ ran: true });
  for (const agent of ["panel", "external"] as const)
    expect(await attempt("never", { agent, approvedBy: "user_alice" })).toMatchObject({
      ran: false,
      text: expect.stringMatching(/^REMOVALS_DISABLED: /),
    });
  // Under Ask me, only AI Assist can ask, and only the account's own user can approve.
  expect(await attempt("ask", { agent: "panel", approvedBy: "user_alice" })).toMatchObject({
    ran: true,
  });
  for (const caller of [
    { agent: "panel" as const },
    { agent: "panel" as const, approvedBy: "user_mallory" },
    { agent: "external" as const, approvedBy: "user_alice" },
  ])
    expect(await attempt("ask", caller)).toMatchObject({
      ran: false,
      text: expect.stringMatching(/^NOT_APPROVED: /),
    });
});
