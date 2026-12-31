import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// Import first: it configures Clerk offline before the app's server modules load.
import { authenticate, sessionToken, signIn } from "../clerkServer";
import {
  Client,
  StreamableHTTPClientTransport,
  type JsonSchemaType,
} from "@modelcontextprotocol/client";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/client/validators/ajv";
import { readCommandStream, testRedisUrl } from "../redis";
import { issueBindProof } from "../../features/agent/server/bindProof";
import { browserCommands } from "../../features/browser/commands";
import { addTracksFromUrls } from "../../features/browser/commands/addTracksFromUrls";
import { collectionCommands } from "../../features/collections/commands";
import { controlCommands } from "../../features/mcp/commands";
import { issueCommandCredential } from "../../features/mcp/server/credential";
import { removalApprovalHeader } from "../../features/mcp/removalApproval";
import { createTestDatabase, snapshot, testServerUrl } from "../sessionFixtures";

// The proxy, Clerk verification, route handlers, authorization, PostgreSQL, and
// Redis are real. An MCP client calls the MCP route; a tab is a reader of the
// commands route's stream that replies through the same route, as the browser does.

const agentCommands = [...browserCommands, ...controlCommands, ...collectionCommands] as const;

const mcp = await import("../../app/api/mcp/route");
const agentAuth = await import("../../app/api/sessions/[id]/agent-auth/route");
const agentThread = await import("../../app/api/sessions/[id]/agent-thread/route");
const agentContext = await import("../../app/api/sessions/[id]/agent-context/route");
const commands = await import("../../app/api/sessions/[id]/commands/route");
const eventsRoute = await import("../../app/api/sessions/[id]/events/route");
const sessions = await import("../../app/api/sessions/route");
const sessionById = await import("../../app/api/sessions/[id]/route");
const settings = await import("../../app/api/account/settings/route");
const collections = await import("../../app/api/collections/route");
const preferences = await import("../../app/api/account/agent-preferences/route");

const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function createSession(user: string) {
  await signIn(user);
  const response = await sessions.POST(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      body: JSON.stringify({ name: "Agent work", snapshot: snapshot() }),
    }),
  );
  return ((await response.json()) as { id: string }).id;
}

async function setRemoteControl(user: string, remoteControl: boolean) {
  await signIn(user);
  await settings.PUT(
    new Request("http://localhost/api/account/settings", {
      method: "PUT",
      body: JSON.stringify({ remoteControl }),
    }),
  );
}

async function setAgentRemovals(user: string, agentRemovals: "ask" | "allow" | "never") {
  await signIn(user);
  await settings.PUT(
    new Request("http://localhost/api/account/settings", {
      method: "PUT",
      body: JSON.stringify({ agentRemovals }),
    }),
  );
}

/** Open the session's command stream as `user`'s tab. */
async function openTab(user: string | null, id: string, tabId: string = crypto.randomUUID()) {
  await signIn(user);
  const controller = new AbortController();
  const response = await commands.GET(
    new Request(`http://localhost/api/sessions/${id}/commands?tab=${tabId}`, {
      signal: controller.signal,
    }),
    params(id),
  );
  if (!response.ok) return { status: response.status, body: await response.json() };
  const close = () => controller.abort();
  return { status: response.status, ...readCommandStream(response.body!, close) };
}

async function reply(user: string, id: string, body: unknown) {
  await signIn(user);
  const response = await commands.POST(
    new Request(`http://localhost/api/sessions/${id}/commands`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
    params(id),
  );
  return { status: response.status, body: await response.json() };
}

/** An MCP client whose every request carries `user`'s Clerk session token. */
async function agent(user: string) {
  const client = new Client({ name: "test-agent", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
      fetch: async (url, init) => {
        await authenticate(sessionToken(user));
        return mcp.POST(new Request(url, init));
      },
    }),
  );
  return client;
}

const navigate = (sessionId: string) => ({
  name: "set_region",
  arguments: { sessionId, region: { chromosome: "chr1", start: 1000, end: 2000 } },
});

/** The data of the next event of `type` a session's event stream sends. */
async function nextEvent(body: ReadableStream<Uint8Array>, type: string) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`The stream ended before a ${type} event`);
    buffered += decoder.decode(value);
    let end: number;
    while ((end = buffered.indexOf("\n\n")) !== -1) {
      const lines = buffered.slice(0, end).split("\n");
      buffered = buffered.slice(end + 2);
      if (lines.includes(`event: ${type}`)) {
        reader.releaseLock();
        return JSON.parse(lines.find((line) => line.startsWith("data: "))!.slice(6));
      }
    }
  }
}

describe.skipIf(!testServerUrl || !testRedisUrl)("agent endpoints", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    vi.stubEnv("DATABASE_URL", database.url);
    vi.stubEnv("REDIS_URL", testRedisUrl);
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", `test-${crypto.randomUUID()}`);
  });

  afterAll(async () => {
    const { closeServerConnections } = await import("../../server");
    await closeServerConnections();
    vi.unstubAllEnvs();
    await database?.drop();
  });

  it("refuses MCP requests without credentials or from another site", async () => {
    await authenticate();
    const anonymous = await mcp.POST(
      new Request("http://localhost/api/mcp", { method: "POST", body: "{}" }),
    );
    expect(anonymous.status).toBe(401);

    await authenticate(sessionToken("user_alice"));
    const crossSite = await mcp.POST(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: { origin: "https://elsewhere.example" },
        body: "{}",
      }),
    );
    expect(crossSite.status).toBe(403);
  });

  it("publishes every command as a tool that names its session", async () => {
    const client = await agent("user_alice");
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name).sort()).toEqual(
      agentCommands.map(({ name }) => name).sort(),
    );
    for (const tool of tools) expect(tool.inputSchema.required).toContain("sessionId");
    await client.close();
  });

  it("requires one set_region input and rejects mixed coordinates and BED text", async () => {
    const sessionId = await createSession("user_alice");
    const client = await agent("user_alice");
    const { tools } = await client.listTools();
    const tool = tools.find(({ name }) => name === "set_region")!;
    const validate = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType);
    const numeric = { chromosome: "chr1", start: 1000, end: 2000 };
    const display = "chr1:1,001-2,000";
    expect(validate({ sessionId, region: display }).valid).toBe(true);
    expect(validate({ sessionId, region: numeric }).valid).toBe(true);
    for (const args of [
      { sessionId },
      { sessionId, region: display, ...numeric },
      { sessionId, region: { ...numeric, display } },
      { sessionId, region: "chr1 1000 2000" },
    ]) {
      expect(validate(args).valid).toBe(false);
      expect(await client.callTool({ name: tool.name, arguments: args })).toMatchObject({
        isError: true,
      });
    }
    await client.close();
  });

  it("runs browser-only tools in the owner's tab and returns the tab's result", async () => {
    const id = await createSession("user_alice");
    const tab = await openTab("user_alice", id);
    if (!("command" in tab)) throw new Error(`Tab was refused: ${tab.status}`);
    const client = await agent("user_alice");

    const call = client.callTool({
      name: "export_image",
      arguments: { sessionId: id, format: "svg" },
    });
    const command = await tab.command();
    expect(command).toMatchObject({
      name: "export_image",
      params: { format: "svg", scale: 2, includeTitles: true, includeRuler: true },
    });
    const value = { filename: "chr12.svg", format: "svg", width: 800, height: 300 };
    expect(
      await reply("user_alice", id, { commandId: command.commandId, result: { ok: true, value } }),
    ).toEqual({ status: 200, body: { ok: true } });
    expect(await call).toMatchObject({ structuredContent: value });
    // The reply was consumed. The relay stops listening in the background, so a
    // repeated reply may still reach it at first.
    await vi.waitFor(async () =>
      expect(
        await reply("user_alice", id, {
          commandId: command.commandId,
          result: { ok: true, value },
        }),
      ).toMatchObject({ status: 409 }),
    );

    tab.close();
    await client.close();
  });

  it("runs state tools directly on the server with 0 tabs open and broadcasts to open SSE streams", async () => {
    const id = await createSession("user_alice");
    const client = await agent("user_alice");

    // 0 tabs open: set_region persists directly to PostgreSQL.
    const headless = await client.callTool(navigate(id));
    expect(headless).toMatchObject({
      structuredContent: {
        region: { chromosome: "chr1", start: 1000, end: 2000 },
        clamped: false,
      },
    });

    // Open two live SSE event streams on the same session.
    await signIn("user_alice");
    const c1 = new AbortController();
    const r1 = await eventsRoute.GET(
      new Request(`http://localhost/api/sessions/${id}/events?sinceRevision=2`, {
        signal: c1.signal,
      }),
      params(id),
    );
    await signIn("user_alice");
    const c2 = new AbortController();
    const r2 = await eventsRoute.GET(
      new Request(`http://localhost/api/sessions/${id}/events?sinceRevision=2`, {
        signal: c2.signal,
      }),
      params(id),
    );
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const readNextUpdated = async (body: ReadableStream<Uint8Array>) => {
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) throw new Error("Stream ended before update");
        buf += decoder.decode(value);
        let idx: number;
        while ((idx = buf.indexOf("\n\n")) !== -1) {
          const frame = buf.slice(0, idx).split("\n");
          buf = buf.slice(idx + 2);
          if (frame.some((line) => line === "event: updated")) {
            const data = frame.find((line) => line.startsWith("data: "))!.slice(6);
            return JSON.parse(data);
          }
        }
      }
    };

    const p1 = readNextUpdated(r1.body!);
    const p2 = readNextUpdated(r2.body!);

    const updated = await client.callTool({
      name: "set_region",
      arguments: { sessionId: id, region: "chr2:501-1,500" },
    });
    expect(updated).toMatchObject({
      structuredContent: {
        region: { chromosome: "chr2", start: 500, end: 1500 },
        clamped: false,
      },
    });

    const [e1, e2] = await Promise.all([p1, p2]);
    expect(e1).toEqual({ type: "updated", revision: 3 });
    expect(e2).toEqual({ type: "updated", revision: 3 });

    // Persisted in PostgreSQL as well.
    await signIn("user_alice");
    const loaded = await (
      await sessionById.GET(new Request("http://localhost"), params(id))
    ).json();
    expect(loaded.snapshot.browser.region).toEqual({ chromosome: "chr2", start: 500, end: 1500 });

    c1.abort();
    c2.abort();
    await client.close();
  });

  it("runs collection tools on the server for the session's assembly, with 0 tabs open", async () => {
    const id = await createSession("user_alice");
    await signIn("user_alice");
    const created = await collections.POST(
      new Request("http://localhost/api/collections", {
        method: "POST",
        body: JSON.stringify({
          assembly: "hg38",
          name: "Liver work",
          tracks: [
            {
              entry: {
                type: "bigwig",
                base: { title: "Liver H3K27ac", display: "full", height: 50, color: "#06da93" },
                config: { url: "https://data.example.test/liver-h3k27ac.bigWig" },
                metadata: { Assay: "ChIP-seq" },
              },
            },
          ],
        }),
      }),
    );
    const mine = (await created.json()) as { id: string; tracks: { id: string }[] };
    const client = await agent("user_alice");

    const listed = await client.callTool({
      name: "list_collections",
      arguments: { sessionId: id },
    });
    expect(listed.structuredContent).toMatchObject({
      assembly: "hg38",
      collections: expect.arrayContaining([
        { id: mine.id, name: "Liver work", source: "mine", trackCount: 1 },
        expect.objectContaining({
          id: "gencode-genes",
          source: "library",
          group: "Gene Annotations",
        }),
      ]),
    });
    const found = await client.callTool({
      name: "find_collection_tracks",
      arguments: { sessionId: id, query: "liver", metadata: { Assay: "ChIP-seq" }, limit: 1 },
    });
    // The Library's liver ChIP-seq tracks match too; the user's collections come first.
    expect(found.structuredContent).toMatchObject({
      total: expect.any(Number),
      tracks: [{ id: mine.tracks[0].id, collectionId: mine.id, title: "Liver H3K27ac" }],
    });
    expect((found.structuredContent as { total: number }).total).toBeGreaterThan(1);

    // Adding the tracks needs no tab either: the server saves them to the session.
    const added = await client.callTool({
      name: "add_collection_tracks",
      arguments: { sessionId: id, trackIds: [mine.tracks[0].id, "mane::select-plus-clinical"] },
    });
    expect(added.structuredContent).toMatchObject({
      added: [{ title: "Liver H3K27ac" }, { title: expect.stringContaining("MANE") }],
      skipped: [],
    });
    await signIn("user_alice");
    const loaded = await (
      await sessionById.GET(new Request("http://localhost"), params(id))
    ).json();
    expect(
      (loaded.snapshot.tracks as { base: { title: string }; source: string }[])
        .slice(-2)
        .map(({ base, source }) => [base.title, source]),
    ).toEqual([
      ["Liver H3K27ac", "user"],
      [expect.stringContaining("MANE"), "host"],
    ]);

    // Another user's agent sees neither the session nor the collection.
    const mallory = await agent("user_mallory");
    expect(
      await mallory.callTool({ name: "list_collections", arguments: { sessionId: id } }),
    ).toMatchObject({ isError: true, content: [{ text: "NOT_FOUND: Session not found" }] });
    await mallory.close();
    await client.close();
  });

  it("saves session tracks to a collection on the server, with 0 tabs open, and tells the session's open streams", async () => {
    const id = await createSession("user_alice");
    const client = await agent("user_alice");

    // With no tab open, the save still happens.
    const saved = await client.callTool({
      name: "save_session_tracks",
      arguments: { sessionId: id, newCollectionName: "From the session" },
    });
    expect(saved.structuredContent).toMatchObject({
      collection: { name: "From the session", trackCount: expect.any(Number) },
    });
    const { collection } = saved.structuredContent as { collection: { id: string } };

    // A tab's event stream hears of the next change, made by renaming the collection.
    await signIn("user_alice");
    const controller = new AbortController();
    const stream = await eventsRoute.GET(
      new Request(`http://localhost/api/sessions/${id}/events?sinceRevision=1`, {
        signal: controller.signal,
      }),
      params(id),
    );
    const heard = nextEvent(stream.body!, "collections-changed");
    expect(
      await client.callTool({
        name: "rename_collection",
        arguments: { sessionId: id, collectionId: collection.id, name: "Renamed" },
      }),
    ).toMatchObject({ structuredContent: { collection: { id: collection.id, name: "Renamed" } } });
    expect(await heard).toEqual({ type: "collections-changed" });
    // The stream stays open for the session's own updates.
    const updated = nextEvent(stream.body!, "updated");
    await client.callTool(navigate(id));
    expect(await updated).toMatchObject({ type: "updated" });

    // The page's own listing shows the change.
    await signIn("user_alice");
    const listing = await (
      await collections.GET(new Request("http://localhost/api/collections?assembly=hg38"))
    ).json();
    expect(listing.collections).toContainEqual(
      expect.objectContaining({ id: collection.id, name: "Renamed" }),
    );

    controller.abort();
    await client.close();
  });

  it.each(["set_track_metadata", "add_tracks_from_urls"])(
    "rejects a reserved metadata field before dispatching %s",
    async (name) => {
      const sessionId = await createSession("user_alice");
      const client = await agent("user_alice");
      const { tools } = await client.listTools();
      const tool = tools.find((tool) => tool.name === name)!;
      const validate = new AjvJsonSchemaValidator().getValidator(
        tool.inputSchema as JsonSchemaType,
      );
      const args = (metadata: unknown) =>
        name === "set_track_metadata"
          ? { sessionId, trackIds: ["signal"], set: metadata }
          : { sessionId, tracks: [{ url: "https://data.example.test/signal.bw", metadata }] };
      expect(
        validate(args({ Assay: "ChIP-seq", Replicate: 1, Flag: true, Note: null })).valid,
      ).toBe(true);
      expect(validate(args({ Assay: ["ChIP-seq"] })).valid).toBe(false);
      expect(validate(args("ChIP-seq")).valid).toBe(false);

      const result = await client.callTool({
        name,
        arguments: args({ ["__proto__"]: "x", Assay: "ChIP-seq" }),
      });
      await client.close();
      expect(result).toMatchObject({
        isError: true,
        content: [{ text: expect.stringMatching(/field can't be named.*__proto__/) }],
      });
    },
  );

  it("gives a tool call its command's time limit, which the MCP route outlasts", async () => {
    const id = await createSession("user_alice");
    const tab = await openTab("user_alice", id);
    if (!("command" in tab)) throw new Error(`Tab was refused: ${tab.status}`);
    const client = await agent("user_alice");
    const limit = addTracksFromUrls.timeoutMs!;
    const started = Date.now();

    const call = client.callTool({
      name: "add_tracks_from_urls",
      arguments: { sessionId: id, tracks: [{ url: "https://data.example.test/signal.bw" }] },
    });
    const command = await tab.command();
    expect(command.expiresAt).toBeGreaterThanOrEqual(started + limit);
    expect(command.expiresAt).toBeLessThanOrEqual(Date.now() + limit);
    const value = { tracks: [] };
    await reply("user_alice", id, { commandId: command.commandId, result: { ok: true, value } });
    expect(await call).toMatchObject({ structuredContent: value });
    for (const { timeoutMs = 5_000 } of agentCommands)
      expect(timeoutMs / 1_000).toBeLessThan(mcp.maxDuration);

    tab.close();
    await client.close();
  });

  it("does not reach a tab for another user's session or with remote control off", async () => {
    const id = await createSession("user_alice");
    const tab = await openTab("user_alice", id);
    if (!("command" in tab)) throw new Error(`Tab was refused: ${tab.status}`);
    let reached = false;
    tab
      .next()
      .then(() => (reached = true))
      .catch(() => {});

    const bob = await agent("user_bob");
    expect(await bob.callTool(navigate(id))).toMatchObject({
      isError: true,
      content: [{ text: expect.stringMatching(/^NOT_FOUND:/) }],
    });
    await bob.close();

    await setRemoteControl("user_alice", false);
    const alice = await agent("user_alice");
    expect(await alice.callTool(navigate(id))).toMatchObject({
      isError: true,
      content: [{ text: expect.stringMatching(/^REMOTE_CONTROL_DISABLED:/) }],
    });
    await alice.close();
    await setRemoteControl("user_alice", true);

    expect(reached).toBe(false);
    tab.close();
  });

  it("reports a session no tab has open for browser-only tools", async () => {
    const id = await createSession("user_alice");
    const client = await agent("user_alice");
    expect(
      await client.callTool({
        name: "export_image",
        arguments: { sessionId: id, format: "svg" },
      }),
    ).toMatchObject({
      isError: true,
      content: [{ text: expect.stringMatching(/^NOT_CONNECTED:/) }],
    });
    await client.close();
  });

  it("lets only the owner attach a tab, one tab at a time, while remote control is on", async () => {
    const id = await createSession("user_alice");
    expect(await openTab(null, id)).toMatchObject({ status: 401 });
    expect(await openTab("user_bob", id)).toMatchObject({ status: 404 });
    expect(await openTab("user_alice", "not-a-session")).toMatchObject({ status: 404 });
    await signIn("user_alice");
    const invalid = await commands.GET(
      new Request(`http://localhost/api/sessions/${id}/commands?tab=nope`),
      params(id),
    );
    expect(invalid.status).toBe(400);

    await setRemoteControl("user_alice", false);
    expect(await openTab("user_alice", id)).toMatchObject({
      status: 403,
      body: { code: "REMOTE_CONTROL_DISABLED" },
    });
    await setRemoteControl("user_alice", true);

    const first = await openTab("user_alice", id);
    expect(first.status).toBe(200);
    expect(await openTab("user_alice", id)).toMatchObject({ status: 409 });
    if ("close" in first) first.close();
  });

  it("accepts replies only from the session's owner", async () => {
    const id = await createSession("user_alice");
    const commandId = crypto.randomUUID();
    const result = { ok: true, value: null };
    expect(await reply("user_bob", id, { commandId, result })).toMatchObject({ status: 404 });
    expect(await reply("user_alice", id, { commandId, result })).toMatchObject({ status: 409 });
    expect(await reply("user_alice", id, { commandId: "nope", result })).toMatchObject({
      status: 400,
    });
  });

  it("authorizes embedded agent sessions and their threads, letting Stop run after RC off", async () => {
    const id = await createSession("user_alice");
    const auth = (query = "") =>
      agentAuth.GET(
        new Request(`http://localhost/api/sessions/${id}/agent-auth${query}`),
        params(id),
      );
    const thread = `http://localhost/api/sessions/${id}/agent-thread`;
    /** Record `conversationId` with `proof`, by default a valid proof from Eve. */
    const bind = async (conversationId: string, proof?: string | null) => {
      const token =
        proof === undefined ? await issueBindProof("user_alice", id, conversationId) : proof;
      return agentThread.POST(
        new Request(thread, {
          method: "POST",
          headers: token ? { "x-genomebrowser-bind-proof": token } : {},
          body: JSON.stringify({ conversationId }),
        }),
        params(id),
      );
    };

    await signIn(null);
    expect((await auth()).status).toBe(401);
    await signIn("user_bob");
    expect((await auth()).status).toBe(404);
    expect((await bind("conversation-bob")).status).toBe(404);

    await signIn("user_alice");
    const allowed = await auth();
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ userId: "user_alice", browserSessionId: id });
    expect(await (await agentThread.GET(new Request(thread), params(id))).json()).toEqual({
      conversationId: null,
    });
    // Stop and follow-ups must name the session's thread.
    expect((await auth("?control=stop")).status).toBe(403);
    expect((await auth("?conversation=conversation-a")).status).toBe(403);

    // A body over the limit is refused as too large, not as invalid JSON.
    const oversized = await agentThread.POST(
      new Request(thread, {
        method: "POST",
        body: JSON.stringify({ conversationId: "x".repeat(2_000) }),
      }),
      params(id),
    );
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toMatchObject({
      message: "The request body is limited to 1 KB",
    });
    const malformed = await agentThread.POST(
      new Request(thread, { method: "POST", body: "{" }),
      params(id),
    );
    expect(malformed.status).toBe(400);

    // Only Eve's one-use proof for this user, session, and conversation records it.
    expect((await bind("conversation-a", null)).status).toBe(403);
    expect(
      (await bind("conversation-a", await issueBindProof("user_alice", id, "conversation-x")))
        .status,
    ).toBe(403);
    expect(
      (await bind("conversation-a", await issueBindProof("user_bob", id, "conversation-a"))).status,
    ).toBe(403);
    const proof = await issueBindProof("user_alice", id, "conversation-a");
    expect((await bind("conversation-a", proof)).status).toBe(200);
    expect((await bind("conversation-a", proof)).status).toBe(403);
    expect((await bind("conversation-a")).status).toBe(200);
    expect((await bind("conversation-b")).status).toBe(409);
    expect(await (await agentThread.GET(new Request(thread), params(id))).json()).toEqual({
      conversationId: "conversation-a",
    });
    expect((await auth("?conversation=conversation-a")).status).toBe(200);
    expect((await auth("?conversation=conversation-b")).status).toBe(403);

    // Another session of the same user cannot reach or take this thread.
    const other = await createSession("user_alice");
    expect(
      (
        await agentThread.POST(
          new Request(`http://localhost/api/sessions/${other}/agent-thread`, {
            method: "POST",
            headers: {
              "x-genomebrowser-bind-proof": await issueBindProof(
                "user_alice",
                other,
                "conversation-a",
              ),
            },
            body: JSON.stringify({ conversationId: "conversation-a" }),
          }),
          params(other),
        )
      ).status,
    ).not.toBe(200);
    expect(
      (
        await agentAuth.GET(
          new Request(
            `http://localhost/api/sessions/${other}/agent-auth?conversation=conversation-a`,
          ),
          params(other),
        )
      ).status,
    ).toBe(403);

    await setRemoteControl("user_alice", false);
    try {
      await signIn("user_alice");
      expect((await auth("?conversation=conversation-a")).status).toBe(403);
      expect((await auth("?control=stop&conversation=conversation-a")).status).toBe(200);
    } finally {
      await setRemoteControl("user_alice", true);
    }

    // Releasing a lost conversation lets the next message start a new thread.
    await signIn("user_alice");
    const release = (conversation: string) =>
      agentThread.DELETE(
        new Request(`${thread}?conversation=${conversation}`, { method: "DELETE" }),
        params(id),
      );
    expect((await release("conversation-b")).status).toBe(204);
    expect((await auth("?conversation=conversation-a")).status).toBe(200);
    expect((await release("conversation-a")).status).toBe(204);
    expect((await bind("conversation-b")).status).toBe(200);

    // Deleting the session ends its conversation in Eve, then deletes its thread. Eve's
    // route on the app's origin is stood in for: it records each request and answers.
    const offline = globalThis.fetch;
    const eve = { status: 503, body: {} as object, requests: [] as object[] };
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      eve.requests.push({
        method: request.method,
        url: request.url,
        session: request.headers.get("x-genomebrowser-session-id"),
      });
      return Response.json(eve.body, { status: eve.status });
    });
    try {
      const remove = () =>
        sessionById.DELETE(
          new Request(`http://localhost/api/sessions/${id}`, { method: "DELETE" }),
          params(id),
        );
      // While Eve cannot confirm the end, the session keeps its thread.
      expect((await remove()).status).toBe(500);
      expect((await auth("?conversation=conversation-b")).status).toBe(200);
      // A conversation Eve no longer holds active has nothing left to end.
      Object.assign(eve, { status: 409, body: { ok: false, code: "session_not_active" } });
      expect((await remove()).status).toBe(204);
      const end = {
        method: "POST",
        url: "http://localhost:3000/eve/v1/session/conversation-b/end",
        session: id,
      };
      expect(eve.requests).toEqual([end, end]);
    } finally {
      vi.stubGlobal("fetch", offline);
    }
    expect((await auth("?control=stop&conversation=conversation-b")).status).toBe(403);
    expect((await bind("conversation-c")).status).toBe(404);
  });

  it("gives Eve its session's facts only with that session's scoped credential", async () => {
    const id = await createSession("user_alice");
    const other = await createSession("user_alice");
    const context = (session: string, bearer?: string) =>
      agentContext.GET(
        new Request(`http://localhost/api/sessions/${session}/agent-context`, {
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
        }),
        params(session),
      );
    await signIn(null);
    expect((await context(id)).status).toBe(401);
    expect((await context(id, sessionToken("user_alice"))).status).toBe(401);
    const { token } = await issueCommandCredential("user_alice", id);
    expect((await context(other, token)).status).toBe(404);
    expect((await context(id, (await issueCommandCredential("user_bob", id)).token)).status).toBe(
      404,
    );
    const allowed = await context(id, token);
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({
      sessionId: id,
      title: "Agent work",
      assembly: "hg38",
      preferences: null,
      agentRemovals: "ask",
    });
    await signIn("user_alice");
    await preferences.PUT(
      new Request("http://localhost/api/account/agent-preferences", {
        method: "PUT",
        body: JSON.stringify({ text: "Explain briefly." }),
      }),
    );
    await settings.PUT(
      new Request("http://localhost/api/account/settings", {
        method: "PUT",
        body: JSON.stringify({ agentRemovals: "allow" }),
      }),
    );
    await signIn(null);
    expect(await (await context(id, token)).json()).toMatchObject({
      preferences: "Explain briefly.",
      agentRemovals: "allow",
    });
    await setRemoteControl("user_alice", false);
    try {
      expect((await context(id, token)).status).toBe(403);
    } finally {
      await setRemoteControl("user_alice", true);
    }
  });

  it("refuses a conversation created while its session is being deleted", async () => {
    const id = await createSession("user_alice");
    const thread = `http://localhost/api/sessions/${id}/agent-thread`;
    const bind = async (conversationId: string) =>
      agentThread.POST(
        new Request(thread, {
          method: "POST",
          headers: {
            "x-genomebrowser-bind-proof": await issueBindProof("user_alice", id, conversationId),
          },
          body: JSON.stringify({ conversationId }),
        }),
        params(id),
      );
    const { getAgentThreads } = await import("../../server");

    // Deletion closes the thread before it removes the session, so a first message
    // sent in between cannot leave a conversation in Eve that nothing names.
    await signIn("user_alice");
    expect(await (await getAgentThreads()).close(id)).toBeNull();
    expect((await bind("conversation-late")).status).toBe(409);

    // If the deletion then fails, the tab releases the closed thread and the session works again.
    const { conversationId: closed } = (await (
      await agentThread.GET(new Request(thread), params(id))
    ).json()) as { conversationId: string };
    await agentThread.DELETE(
      new Request(`${thread}?conversation=${encodeURIComponent(closed)}`, { method: "DELETE" }),
      params(id),
    );
    expect((await bind("conversation-next")).status).toBe(200);
    // A session that has a conversation keeps it for the deletion to end.
    const threads = await getAgentThreads();
    expect(await threads.close(id)).toBe("conversation-next");
    expect(await threads.close(id)).toBe("conversation-next");
    // Its tab, told the conversation ended, cannot free the slot for another to bind.
    const release = (conversation: string) =>
      agentThread.DELETE(
        new Request(`${thread}?conversation=${conversation}`, { method: "DELETE" }),
        params(id),
      );
    expect((await release("conversation-next")).status).toBe(204);
    expect((await bind("conversation-late")).status).toBe(409);
    expect(await threads.current(id)).toBe("conversation-next");
    expect(await threads.owns(id, "conversation-next")).toBe(true);

    // Once the deletion fails, the conversation can be released again.
    await threads.reopen(id, "conversation-next");
    expect((await release("conversation-next")).status).toBe(204);
    expect((await bind("conversation-again")).status).toBe(200);
  });

  it("accepts a scoped Eve credential only for its own session, namespace, and enabled RC", async () => {
    const id = await createSession("user_alice");
    const other = await createSession("user_alice");
    const { token } = await issueCommandCredential("user_alice", id);

    const connectWithToken = async (bearer: string) => {
      const client = new Client({ name: "eve-test", version: "0.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
          fetch: async (url, init) => {
            await authenticate();
            const headers = new Headers(init?.headers);
            headers.set("authorization", `Bearer ${bearer}`);
            return mcp.POST(new Request(url, { ...init, headers }));
          },
        }),
      );
      return client;
    };

    const client = await connectWithToken(token);
    expect(await client.callTool(navigate(other))).toMatchObject({
      isError: true,
      content: [{ text: expect.stringMatching(/^FORBIDDEN:/) }],
    });

    // A state tool runs on the server for the credential's own session.
    expect(await client.callTool(navigate(id))).toMatchObject({
      structuredContent: { region: { chromosome: "chr1", start: 1000, end: 2000 }, clamped: false },
    });

    // A browser tool reaches the tab holding the credential's own session.
    const tab = await openTab("user_alice", id);
    if (!("command" in tab)) throw new Error(`Tab was refused: ${tab.status}`);
    const call = client.callTool({
      name: "export_image",
      arguments: { sessionId: id, format: "svg" },
    });
    const command = await tab.command();
    const value = { filename: "chr1.svg", format: "svg", width: 800, height: 300 };
    await reply("user_alice", id, { commandId: command.commandId, result: { ok: true, value } });
    expect(await call).toMatchObject({ structuredContent: value });

    await setRemoteControl("user_alice", false);
    try {
      expect(await client.callTool(navigate(id))).toMatchObject({
        isError: true,
        content: [{ text: expect.stringMatching(/^REMOTE_CONTROL_DISABLED:/) }],
      });
    } finally {
      await setRemoteControl("user_alice", true);
    }
    tab.close();
    await client.close();

    // A credential issued in another deployment's namespace must be rejected.
    const previousDeployment = process.env.VERCEL_DEPLOYMENT_ID;
    let foreignToken: string;
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", `other-${crypto.randomUUID()}`);
    try {
      ({ token: foreignToken } = await issueCommandCredential("user_alice", id));
    } finally {
      vi.stubEnv("VERCEL_DEPLOYMENT_ID", previousDeployment ?? "");
    }
    await authenticate();
    const rejected = await mcp.POST(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: { authorization: `Bearer ${foreignToken}` },
        body: "{}",
      }),
    );
    expect(rejected.status).toBe(401);
  });
  it("removes session tracks without a tab only as the account's Agent removals setting allows", async () => {
    const id = await createSession("user_alice");
    const removeSignal = {
      name: "remove_tracks",
      arguments: { sessionId: id, trackIds: ["signal"] },
    };
    const tracks = async () => {
      await signIn("user_alice");
      const response = await sessionById.GET(
        new Request(`http://localhost/api/sessions/${id}`),
        params(id),
      );
      const { snapshot } = (await response.json()) as {
        snapshot: { tracks: { base: { id: string } }[] };
      };
      return snapshot.tracks.map(({ base }) => base.id);
    };
    const panel = async (approvedBy?: string) => {
      const { token } = await issueCommandCredential("user_alice", id);
      const client = new Client({ name: "eve-test", version: "0.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
          fetch: async (url, init) => {
            await authenticate();
            const headers = new Headers(init?.headers);
            headers.set("authorization", `Bearer ${token}`);
            if (approvedBy) headers.set(removalApprovalHeader, approvedBy);
            return mcp.POST(new Request(url, { ...init, headers }));
          },
        }),
      );
      return client;
    };
    const external = await agent("user_alice");
    const before = await tracks();
    expect(before).toContain("signal");

    await setAgentRemovals("user_alice", "ask");
    try {
      // Under Ask me, only AI Assist may remove, with the user's own approval.
      for (const client of [external, await panel(), await panel("user_bob")])
        expect(await client.callTool(removeSignal)).toMatchObject({
          isError: true,
          content: [{ text: expect.stringMatching(/^NOT_APPROVED:/) }],
        });
      await setAgentRemovals("user_alice", "never");
      expect(await (await panel("user_alice")).callTool(removeSignal)).toMatchObject({
        isError: true,
        content: [{ text: expect.stringMatching(/^REMOVALS_DISABLED:/) }],
      });
      expect(await tracks()).toEqual(before);

      await setAgentRemovals("user_alice", "ask");
      expect(await (await panel("user_alice")).callTool(removeSignal)).toMatchObject({
        structuredContent: { removed: [{ id: "signal" }] },
      });
      expect(await tracks()).toEqual(before.filter((track) => track !== "signal"));

      await setAgentRemovals("user_alice", "allow");
      expect(
        await external.callTool({
          name: "remove_tracks",
          arguments: { sessionId: id, trackIds: ["ruler"] },
        }),
      ).toMatchObject({ structuredContent: { removed: [{ id: "ruler" }] } });
      expect(await tracks()).toEqual(
        before.filter((track) => !["signal", "ruler"].includes(track)),
      );
    } finally {
      await setAgentRemovals("user_alice", "ask");
      await external.close();
    }
  });
});
