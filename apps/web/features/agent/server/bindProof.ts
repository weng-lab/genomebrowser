import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { sessionIdSchema } from "../../sessions/id";
import { agentRedisNamespace } from "../../../platform/server/deployment";
import { withAgentRedis } from "../../../platform/server/accessRedis";

// Imported by both Next.js and Eve's Nitro runtime, so this file cannot import `server-only`.

const bindSchema = z.object({
  userId: z.string().min(1),
  sessionId: sessionIdSchema,
  conversationId: z.string().min(1),
});
const bindKey = (token: string) =>
  `${agentRedisNamespace()}:bind:${createHash("sha256").update(token).digest("hex")}`;

/**
 * Prove, for one minute and one use, that Eve created `conversationId` for this
 * user and browser session, so the app records it as the session's thread.
 * Browser callers cannot mint one, so they cannot claim another conversation.
 */
export async function issueBindProof(userId: string, sessionId: string, conversationId: string) {
  const value = bindSchema.parse({ userId, sessionId, conversationId });
  const token = `gbbind_${randomBytes(32).toString("base64url")}`;
  await withAgentRedis(async (redis) => {
    await redis.set(bindKey(token), JSON.stringify(value), { EX: 60 });
  });
  return token;
}

/** Use up a bind proof, returning what it proves, or null when it is missing, expired, or used. */
export async function consumeBindProof(token: string) {
  if (!/^gbbind_[A-Za-z0-9_-]{43}$/.test(token)) {
    return null;
  }
  const raw = await withAgentRedis((redis) => redis.getDel(bindKey(token)));
  return raw ? bindSchema.parse(JSON.parse(raw)) : null;
}
