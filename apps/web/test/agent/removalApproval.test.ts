import type { ApprovalContext, ApprovalResponseContext } from "eve/tools/approval";
import { describe, expect, it, vi } from "vitest";
import type { AgentRemovals } from "../../features/account/settings";
import { removalApproval } from "../../features/agent/server/removalApproval";

// The policy AI Assist's connection gives Eve: it decides, for each tool call, whether to run,
// refuse, or ask the user, from the tool's MCP annotations and the account's setting.

const signal = new AbortController().signal;
const caller = { userId: "user_alice", browserSessionId: crypto.randomUUID() };

/** A tool call of AI Assist's conversation, as Eve's policy sees it. */
const call = (toolName: string, destructive: boolean, initiator: object | null = caller) =>
  ({
    abortSignal: signal,
    callId: "call_1",
    toolName,
    toolAnnotations: destructive ? { destructiveHint: true } : { readOnlyHint: true },
    toolInput: { trackIds: ["a", "b"] },
    session: { auth: { initiator: initiator && { attributes: initiator } } },
  }) as unknown as ApprovalContext;

describe("removalApproval", () => {
  it("decides destructive calls by the account's setting, and leaves other tools alone", async () => {
    const readSetting = vi.fn<(userId: string, sessionId: string) => Promise<AgentRemovals>>();
    const { request } = removalApproval(readSetting);

    expect(await request(call("genomebrowser__list_tracks", false))).toBeUndefined();
    expect(readSetting).not.toHaveBeenCalled();

    readSetting.mockResolvedValue("ask");
    expect(await request(call("genomebrowser__remove_tracks", true))).toBe("user-approval");
    expect(readSetting).toHaveBeenLastCalledWith(caller.userId, caller.browserSessionId, signal);
    readSetting.mockResolvedValue("allow");
    expect(await request(call("genomebrowser__remove_tracks", true))).toBe("approved");
    readSetting.mockResolvedValue("never");
    expect(await request(call("genomebrowser__remove_tracks", true))).toMatchObject({
      type: "denied",
    });
    // A setting it can't read asks rather than run or refuse.
    readSetting.mockRejectedValue(new Error("Unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await request(call("genomebrowser__remove_tracks", true))).toBe("user-approval");
    // A call outside a signed-in user's session is refused.
    expect(await request(call("genomebrowser__remove_tracks", true, null))).toMatchObject({
      type: "denied",
    });
  });

  it("asks in words about what goes, and takes answers only from the user who asked", () => {
    const { prompt, response } = removalApproval(async () => "ask");
    expect(prompt!({ callId: "c", toolName: "genomebrowser__remove_tracks", input: {} })).toMatch(
      /^Remove 0 tracks from this session\?/,
    );
    expect(
      prompt!({
        callId: "c",
        toolName: "genomebrowser__remove_collection_tracks",
        input: { trackIds: ["a"] },
      }),
    ).toMatch(/^Remove 1 track from your collections\? You can restore it/);
    expect(
      prompt!({
        callId: "c",
        toolName: "delete_collections",
        input: { collectionIds: ["a", "b", "a"] },
      }),
    ).toMatch(/^Delete 2 collections and their tracks\? You can restore them/);

    const answer = (asker: string, responder: string) =>
      response!({
        request: { principal: { attributes: { userId: asker } } },
        response: { decision: "approve", principal: { attributes: { userId: responder } } },
      } as unknown as ApprovalResponseContext);
    expect(answer("user_alice", "user_alice")).toEqual({ status: "allowed" });
    expect(answer("user_alice", "user_mallory")).toMatchObject({ status: "rejected" });
  });
});
