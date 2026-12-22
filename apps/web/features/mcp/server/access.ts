import "server-only";
import type { CommandAgent } from "../../../platform/commands";
import { AccountSettingsError } from "../../account/settings";
import type { AccountSettingsStore } from "../../account/server/settings";
import { SessionError, type Sessions } from "../../sessions/server/sessions";

/** The acting account's saved sessions and settings. */
export type AgentAccount = { sessions: Sessions; settings: Pick<AccountSettingsStore, "get"> };

export type RemoteControlDenial = {
  code: "UNAUTHENTICATED" | "REMOTE_CONTROL_DISABLED" | "NOT_FOUND";
  error: string;
};

/**
 * Whether the acting account may control `sessionId` remotely: it is signed in,
 * its saved Remote Control preference is on, and it owns the session. Knowing a
 * session ID grants nothing. Returns why not, or null when allowed; storage
 * failures reject.
 */
export async function authorizeRemoteControl(
  { sessions, settings }: AgentAccount,
  sessionId: string,
): Promise<RemoteControlDenial | null> {
  try {
    if (!(await settings.get()).remoteControl) {
      const error = "Remote control is turned off for this account";
      return { code: "REMOTE_CONTROL_DISABLED", error };
    }
    await sessions.authorize(sessionId);
    return null;
  } catch (error) {
    if (
      (error instanceof AccountSettingsError || error instanceof SessionError) &&
      error.code === "UNAUTHENTICATED"
    )
      return { code: "UNAUTHENTICATED", error: "Sign in to use remote control" };
    if (error instanceof SessionError && error.code === "NOT_FOUND")
      return { code: "NOT_FOUND", error: "Session not found" };
    throw error;
  }
}

export type RemovalDenial = { code: "REMOVALS_DISABLED" | "NOT_APPROVED"; error: string };

/**
 * Whether the caller may run a command that removes something of the account's, as its Agent
 * removals setting says: `allow` lets it, `never` refuses, and `ask` lets only an AI Assist call
 * that the account's user approved, since the app can ask through no other agent. Returns why
 * not, or null when allowed; storage failures reject.
 */
export async function authorizeRemoval(
  { settings }: Pick<AgentAccount, "settings">,
  caller: { userId: string; agent: CommandAgent; approvedBy?: string },
): Promise<RemovalDenial | null> {
  const { agentRemovals } = await settings.get();
  if (agentRemovals === "allow") return null;
  if (agentRemovals === "never")
    return {
      code: "REMOVALS_DISABLED",
      error:
        "Agent removals are turned off for this account. Ask the user to remove it themselves, or to allow agent removals in Settings.",
    };
  if (caller.agent === "panel")
    return caller.approvedBy === caller.userId
      ? null
      : { code: "NOT_APPROVED", error: "The user didn't approve this removal." };
  return {
    code: "NOT_APPROVED",
    error:
      "Agent removals are set to Ask me, and only the app's AI Assist can ask the user. Ask the user to remove it themselves, or to set Agent removals to Allow in Settings.",
  };
}
