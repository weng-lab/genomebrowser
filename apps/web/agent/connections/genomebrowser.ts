import { defineDynamic, defineMcpClientConnection } from "eve/connections";
import { fetchAgentContext } from "../../features/agent/server/agentContext";
import { removalApproval } from "../../features/agent/server/removalApproval";
import { removalApprovalHeader } from "../../features/mcp/removalApproval";
import { issueCommandCredential } from "../../features/mcp/server/credential";
import { agentAppOrigin, agentDeploymentHeaders } from "../../platform/server/deployment";
import { sessionIdSchema } from "../../features/sessions/id";

export default defineDynamic(() =>
  defineMcpClientConnection({
    url: new URL("/api/mcp", agentAppOrigin()).href,
    // A call the user approved says who approved it, so the server can require approval too.
    headers: async (ctx) => {
      const approvedBy = ctx.approval?.responder.attributes.userId;
      return {
        ...(await agentDeploymentHeaders()),
        ...(typeof approvedBy === "string" && { [removalApprovalHeader]: approvedBy }),
      };
    },
    approval: removalApproval(
      async (userId, sessionId, signal) =>
        (await fetchAgentContext(userId, sessionId, signal)).agentRemovals,
    ),
    description:
      "Control the user's open genome browser session and their track collections: inspect, add, sort, and remove tracks, navigate to coordinates, edit track metadata, export images, and find, save, organize, and remove collection tracks.",
    instanceKey: "genomebrowser",
    auth: (ctx) => ({
      principalType: "user",
      async getToken() {
        const caller = ctx.session.auth.initiator;
        const current = ctx.session.auth.current;
        const userId = caller?.attributes.userId;
        if (typeof userId !== "string" || !userId) throw new Error("Sign in to use browser tools");
        // Tools act for the user and session that started the conversation; anyone else's turn gets none.
        if (
          current?.attributes.userId !== userId ||
          current.attributes.browserSessionId !== caller?.attributes.browserSessionId
        )
          throw new Error("Browser tools act only for the session that started this conversation");
        return issueCommandCredential(
          userId,
          sessionIdSchema.parse(caller?.attributes.browserSessionId),
        );
      },
    }),
    toolCall: {
      providedArguments: {
        sessionId: (ctx) =>
          sessionIdSchema.parse(ctx.session.auth.initiator?.attributes.browserSessionId),
      },
    },
  }),
);
