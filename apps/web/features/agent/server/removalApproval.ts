import type { ApprovalConfiguration, ApprovalStatus } from "eve/tools/approval";
import type { AgentRemovals } from "../../account/settings";

// Imported by Eve's Nitro runtime, so this file cannot import `server-only`.

type Input = Record<string, unknown>;

const count = (input: Input, key: string) => {
  const ids = input[key];
  return Array.isArray(ids) ? ids.length : 0;
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the user is asked to approve, by the bare tool name the app's MCP server publishes. */
function question(toolName: string, input: Input) {
  const kept = "You can restore them from Recently deleted on the Collections page.";
  switch (toolName) {
    case "remove_tracks":
      return `Remove ${plural(count(input, "trackIds"), "track", "tracks")} from this session? The session keeps no copy; Undo won't bring them back.`;
    case "remove_collection_tracks":
      return `Remove ${plural(count(input, "trackIds"), "track", "tracks")} from your collections? ${kept}`;
    case "delete_collections":
      return `Delete ${plural(count(input, "collectionIds"), "collection", "collections")} and the tracks in them? ${kept}`;
    default:
      return `Let the agent run ${toolName}? It removes something of yours.`;
  }
}

/**
 * When AI Assist may call a tool the app marks destructive (MCP's `destructiveHint`), as the
 * user's Agent removals setting says, which `readSetting` reads for the conversation's user and
 * session: ask the user in AI Assist, run it, or refuse it. A setting that can't be read asks.
 * Only the user who started the conversation can answer. Other tools run without asking.
 */
export function removalApproval(
  readSetting: (userId: string, sessionId: string, signal: AbortSignal) => Promise<AgentRemovals>,
): ApprovalConfiguration {
  return {
    async request(ctx): Promise<ApprovalStatus> {
      if (ctx.toolAnnotations?.destructiveHint !== true) return undefined;
      const caller = ctx.session.auth.initiator?.attributes;
      if (typeof caller?.userId !== "string" || typeof caller.browserSessionId !== "string")
        return { type: "denied", reason: "Removals act only for a signed-in user's session." };
      let setting: AgentRemovals;
      try {
        setting = await readSetting(caller.userId, caller.browserSessionId, ctx.abortSignal);
      } catch (error) {
        ctx.abortSignal.throwIfAborted();
        console.error("Could not read the Agent removals setting; asking the user", error);
        return "user-approval";
      }
      if (setting === "allow") return "approved";
      if (setting === "never")
        return {
          type: "denied",
          reason:
            "The user turned agent removals off. Ask them to remove it themselves, or to allow agent removals in Settings.",
        };
      return "user-approval";
    },
    prompt: ({ toolName, input }) => question(toolName.split("__").at(-1)!, input),
    response({ request, response }) {
      const asker = request.principal?.attributes.userId;
      return typeof asker === "string" && response.principal.attributes.userId === asker
        ? { status: "allowed" }
        : { status: "rejected", reason: "Only the user who started this conversation can answer." };
    },
  };
}
