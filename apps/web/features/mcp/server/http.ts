import "server-only";
import { z } from "zod";
import { commandReplySchema } from "../../../platform/commands";
import { readJsonBody } from "../../../platform/server/readJsonBody";
import { jsonError, noStoreHeaders } from "../../../platform/server/respond";
import { authorizeRemoteControl } from "./access";
import type { AgentAccount, RemoteControlDenial } from "./access";
import type { CommandRelay } from "./relay";

/** Resolved for each request, so missing configuration is reported like any other outage. */
type Dependencies = { account: () => Promise<AgentAccount>; relay: () => CommandRelay };

const statuses: Record<RemoteControlDenial["code"], number> = {
  UNAUTHENTICATED: 401,
  REMOTE_CONTROL_DISABLED: 403,
  NOT_FOUND: 404,
};

/** Convert an account/session authorization denial into its uncached JSON error response. */
export function denialResponse(denied: RemoteControlDenial) {
  return jsonError(statuses[denied.code], denied.code, denied.error);
}

/** Run one tab request for the session, once the acting account may control it remotely. */
export async function withAuthorizedAccess(
  sessionId: string,
  account: () => Promise<AgentAccount>,
  operation: () => Promise<Response>,
) {
  try {
    const denied = await authorizeRemoteControl(await account(), sessionId);
    if (denied) {
      return denialResponse(denied);
    }
    return await operation();
  } catch (error) {
    console.error("Remote control request failed", error);
    return jsonError(503, "UNAVAILABLE", "Remote control is unavailable");
  }
}

/**
 * Open the SSE stream of agent commands for one connection of the browser tab
 * named by the `tab` query parameter. A tab keeps the same ID while it
 * reconnects; another tab is refused with 409 while one holds the session.
 */
export function openCommandStream(
  request: Request,
  sessionId: string,
  { account, relay }: Dependencies,
) {
  const tabId = z.uuid().safeParse(new URL(request.url).searchParams.get("tab"));
  if (!tabId.success) {
    return Promise.resolve(jsonError(400, "INVALID_INPUT", "Invalid tab ID"));
  }
  return withAuthorizedAccess(sessionId, account, async () => {
    const stream = await relay().attach(sessionId, tabId.data, request.signal);
    if (stream === "taken") {
      return jsonError(409, "TAKEN", "The session is already connected in another tab");
    }
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  });
}

/** Deliver a tab's reply, of at most 1 MB, to the command waiting for it. */
export function receiveCommandReply(
  request: Request,
  sessionId: string,
  { account, relay }: Dependencies,
) {
  return withAuthorizedAccess(sessionId, account, async () => {
    let body: unknown;
    try {
      body = await readJsonBody(request, {
        maxBytes: 1_048_576,
        tooLarge: () => new RangeError(),
        invalid: () => new SyntaxError(),
      });
    } catch (error) {
      if (error instanceof RangeError) {
        return jsonError(413, "INVALID_INPUT", "Replies are limited to 1 MB");
      }
      return jsonError(400, "INVALID_INPUT", "The request body must be JSON");
    }
    const reply = commandReplySchema.safeParse(body);
    if (!reply.success) {
      return jsonError(400, "INVALID_INPUT", "Invalid command reply");
    }
    if (!(await relay().reply(sessionId, reply.data))) {
      return jsonError(409, "NOT_PENDING", "Command is not pending for this session");
    }
    return Response.json({ ok: true }, { headers: noStoreHeaders });
  });
}
