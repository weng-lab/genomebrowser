import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, it } from "vitest";
import { controlCommands } from "../features/agent/commands";
import type { AgentAccount } from "../features/agent/server/access";
import { browserCommands } from "../features/browser/commands";
import { createMcpEndpoint } from "../features/mcp/server/mcp";

const commands = [...browserCommands, ...controlCommands] as const;

// The endpoint resolves the account, session service, and relay only for a tool call,
// so missing configuration fails that call as UNAVAILABLE instead of every MCP request.
async function connect(dependencies: Omit<Parameters<typeof createMcpEndpoint>[0], "commands">) {
  const endpoint = createMcpEndpoint({ commands, ...dependencies });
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
