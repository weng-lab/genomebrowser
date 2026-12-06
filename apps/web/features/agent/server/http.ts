import "server-only";
import { z } from "zod";
import { readJsonBody } from "../../../platform/server/readJsonBody";
import type { AccountSettingsStore } from "../../account/server/settings";
import { authorizeRemoteControl, type AgentAccount } from "../../mcp/server/access";
import {
  noStoreHeaders,
  remoteControlDenialResponse,
  remoteControlError,
  withAuthorizedRemoteControl,
} from "../../mcp/server/http";
import { sessionIdSchema } from "../../sessions/schema";
import { SessionError } from "../../sessions/server/sessions";
import type { AgentThreads } from "./threads";

type AgentAuthDependencies = {
  userId: () => Promise<string | null>;
  account: () => Promise<AgentAccount>;
  threads: () => Promise<AgentThreads>;
};
type ThreadDependencies = {
  account: () => Promise<AgentAccount>;
  threads: () => Promise<AgentThreads>;
};
type BindDependencies = ThreadDependencies & {
  userId: () => Promise<string | null>;
  /** What a bind proof from Eve proves, using it up, or null when it proves nothing. */
  proof: (
    token: string,
  ) => Promise<{ userId: string; sessionId: string; conversationId: string } | null>;
};

type EndDependencies = {
  threads: () => Promise<AgentThreads>;
  /** End a conversation in Eve as the request's user, rejecting when Eve cannot confirm it. */
  end: (request: Request, sessionId: string, conversationId: string) => Promise<void>;
};

const conversationSchema = z.object({ conversationId: z.string().min(1).max(200) });

/**
 * Authorize the embedded agent to act on `sessionId` for the signed-in account.
 * A request on an existing conversation names it in `conversation`, which must
 * be the session's thread. Stop requests (`control=stop`) skip the Remote
 * Control check, so Stop still works after the preference is turned off.
 */
export async function authorizeAgentSession(
  request: Request,
  sessionId: string,
  { userId, account, threads }: AgentAuthDependencies,
) {
  const stopping = new URL(request.url).searchParams.get("control") === "stop";
  try {
    const actingUser = await userId();
    if (!actingUser)
      return remoteControlError(401, "UNAUTHENTICATED", "Sign in to use remote control");
    if (!sessionIdSchema.safeParse(sessionId).success)
      return remoteControlError(404, "NOT_FOUND", "Session not found");
    if (!stopping) {
      const denied = await authorizeRemoteControl(await account(), sessionId);
      if (denied) return remoteControlDenialResponse(denied);
    }
    // Only a conversation's own session may read, continue, or stop it.
    const conversation = new URL(request.url).searchParams.get("conversation");
    const foreign = conversation
      ? !(await (await threads()).owns(sessionId, conversation))
      : stopping;
    if (foreign)
      return remoteControlError(
        403,
        "FORBIDDEN",
        "This agent conversation is not this session's thread",
      );
    return Response.json(
      { userId: actingUser, browserSessionId: sessionId },
      { headers: noStoreHeaders },
    );
  } catch (cause) {
    console.error("Agent session authorization failed", cause);
    return remoteControlError(503, "UNAVAILABLE", "Remote control is unavailable");
  }
}

/** The session's current agent conversation, or null before its first message. */
export function readAgentThread(sessionId: string, { account, threads }: ThreadDependencies) {
  return withAuthorizedRemoteControl(sessionId, account, async () =>
    Response.json(
      { conversationId: await (await threads()).current(sessionId) },
      { headers: noStoreHeaders },
    ),
  );
}

/**
 * Record a conversation Eve just created as the session's thread. Eve's bind
 * proof must name this user, session, and conversation, so no caller can claim
 * a conversation Eve did not create for them. Refused with 409 when the session
 * already has another one, such as one another tab started.
 */
export function bindAgentThread(
  request: Request,
  sessionId: string,
  { account, threads, userId, proof }: BindDependencies,
) {
  return withAuthorizedRemoteControl(sessionId, account, async () => {
    const token = request.headers.get("x-genomebrowser-bind-proof");
    const proven = token ? await proof(token) : null;
    let body: unknown;
    try {
      body = await readJsonBody(request, {
        maxBytes: 1_024,
        tooLarge: () => new RangeError(),
        invalid: () => new SyntaxError(),
      });
    } catch (cause) {
      if (cause instanceof RangeError)
        return remoteControlError(413, "INVALID_INPUT", "The request body is limited to 1 KB");
      return remoteControlError(400, "INVALID_INPUT", "The request body must be JSON");
    }
    const input = conversationSchema.safeParse(body);
    if (!input.success) return remoteControlError(400, "INVALID_INPUT", "Invalid conversation ID");
    if (
      !proven ||
      proven.userId !== (await userId()) ||
      proven.sessionId !== sessionId ||
      proven.conversationId !== input.data.conversationId
    )
      return remoteControlError(
        403,
        "FORBIDDEN",
        "Only the agent can record a session's conversation",
      );
    if (!(await (await threads()).bind(sessionId, input.data.conversationId)))
      return remoteControlError(
        409,
        "CONFLICT",
        "This session already has another agent conversation",
      );
    return Response.json(input.data, { headers: noStoreHeaders });
  });
}

/** Release the session's thread named by `conversation`, such as one Eve no longer has. */
export function releaseAgentThread(
  request: Request,
  sessionId: string,
  { account, threads }: ThreadDependencies,
) {
  return withAuthorizedRemoteControl(sessionId, account, async () => {
    const conversation = new URL(request.url).searchParams.get("conversation");
    if (!conversation)
      return remoteControlError(400, "INVALID_INPUT", "Name the conversation to release");
    await (await threads()).release(sessionId, conversation);
    return new Response(null, { status: 204, headers: noStoreHeaders });
  });
}

type ContextDependencies = {
  /** The user and session a scoped Eve credential names, or null when it is not valid. */
  credential: (token: string) => Promise<{ userId: string; sessionId: string } | null>;
  account: (
    userId: string,
  ) => Promise<AgentAccount & { settings: Pick<AccountSettingsStore, "get" | "agentPreferences"> }>;
};

/**
 * What the agent knows about its session before each message: its ID, title,
 * and assembly, and the user's preferences. Eve asks with the scoped credential
 * it holds for the session.
 */
export async function readAgentContext(
  request: Request,
  sessionId: string,
  { credential, account }: ContextDependencies,
) {
  try {
    const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const caller = token ? await credential(token) : null;
    if (!caller)
      return remoteControlError(401, "UNAUTHENTICATED", "A scoped agent credential is required");
    if (caller.sessionId !== sessionId)
      return remoteControlError(404, "NOT_FOUND", "Session not found");
    const acting = await account(caller.userId);
    const denied = await authorizeRemoteControl(acting, sessionId);
    if (denied) return remoteControlDenialResponse(denied);
    const session = await acting.sessions.load(sessionId);
    const preferences = (await acting.settings.agentPreferences()).text || null;
    return Response.json(
      {
        sessionId,
        title: session.name,
        assembly: session.snapshot.browser.assembly,
        preferences,
      },
      { headers: noStoreHeaders },
    );
  } catch (cause) {
    if (cause instanceof SessionError && cause.code === "NOT_FOUND")
      return remoteControlError(404, "NOT_FOUND", "Session not found");
    console.error("Agent context request failed", cause);
    return remoteControlError(503, "UNAVAILABLE", "The agent's session context is unavailable");
  }
}

/**
 * End the agent conversation of a session, if the acting user owns it and it
 * has one, keep it from gaining another, then `remove` the session. Eve keeps
 * a conversation's messages until it ends, and the thread record that names it
 * is deleted with the session. Rejects when Eve cannot confirm the end or
 * `remove` fails; the session then keeps its thread, and the deletion can be
 * retried.
 */
export async function endAgentThread(
  request: Request,
  sessionId: string,
  { threads, end }: EndDependencies,
  remove: () => Promise<void>,
) {
  const agentThreads = await threads();
  const conversationId = await agentThreads.close(sessionId);
  try {
    if (conversationId) await end(request, sessionId, conversationId);
    await remove();
  } catch (cause) {
    if (conversationId)
      await agentThreads.reopen(sessionId, conversationId).catch((error: unknown) => {
        console.error("Could not reopen an agent thread after a failed deletion", error);
      });
    throw cause;
  }
}
