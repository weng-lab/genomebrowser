import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, it, vi } from "vitest";
import { controlCommands } from "../features/mcp/commands";
import type { AgentAccount } from "../features/mcp/server/access";
import { browserCommands } from "../features/browser/commands";
import { collectionCommands, type CollectionsAccountApp } from "../features/collections/commands";
import { createMcpEndpoint } from "../features/mcp/server/mcp";

const commands = [...browserCommands, ...controlCommands, ...collectionCommands] as const;
const notReached = () => Promise.reject(new Error("Not reached"));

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
  settings: { get: async () => ({ remoteControl: true }) },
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
    structuredContent: { assembly: "mm10", collections: [] },
  });
  expect(accountApp).toHaveBeenCalledExactlyOnceWith("user_alice", sessionId);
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
      settings: { get: async () => ({ remoteControl: false }) },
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
