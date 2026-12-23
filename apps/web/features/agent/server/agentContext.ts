import { z } from "zod";
import { issueCommandCredential } from "../../mcp/server/credential";
import { agentAppOrigin, agentDeploymentHeaders } from "../../../platform/server/deployment";
import { agentRemovalsSchema } from "../../account/settings";

// Imported by Eve's Nitro runtime, so this file cannot import `server-only`.

const agentContextSchema = z.object({
  sessionId: z.string(),
  title: z.string(),
  assembly: z.string(),
  preferences: z.string().nullable(),
  agentRemovals: agentRemovalsSchema,
});
export type AgentContext = z.infer<typeof agentContextSchema>;

/**
 * Ask the app what the agent should know about its session and the user's settings, with a
 * scoped credential for `userId` and `sessionId`. Rejects when the app can't say.
 */
export async function fetchAgentContext(userId: string, sessionId: string, signal: AbortSignal) {
  const { token } = await issueCommandCredential(userId, sessionId);
  const response = await fetch(
    new URL(`/api/sessions/${sessionId}/agent-context`, agentAppOrigin()),
    {
      headers: { ...(await agentDeploymentHeaders()), authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    },
  );
  if (!response.ok) throw new Error(`The session's context is unavailable (${response.status})`);
  return agentContextSchema.parse(await response.json());
}
