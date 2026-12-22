"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { SessionSnapshot } from "eve/client";
import { activeTurn, openInteractions } from "eve/events";
import { Button } from "../../../shared/ui/Button";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { TextField } from "../../../shared/ui/TextField";
import { useHoldSession } from "../../sessions/SessionProvider";
import { useAgentControlHandle } from "../../mcp/RemoteControlProvider";
import { useAgentSession } from "../useAgentSession";
import { isLostConversation, useAgentThread } from "../useAgentThread";

type ChatProps = { sessionId: string; signal: AbortSignal; connected: boolean };

/** The browser session's agent thread, remounted when the browser session changes. */
export function AgentChat({ sessionId, signal, connected }: ChatProps) {
  const thread = useAgentThread(sessionId, signal);
  if (thread.status === "loading") return <StatusMessage message="Loading the conversation…" />;
  if (thread.status === "failed")
    return <InlineAlert severity="error">{thread.error.message}</InlineAlert>;
  return (
    <Conversation
      sessionId={sessionId}
      signal={signal}
      connected={connected}
      saved={thread.saved}
      replace={thread.replace}
    />
  );
}

/** The message box's label: what the agent waits for, if anything. */
function messageLabel(pending: ReturnType<typeof openInteractions>) {
  const request = pending[0]?.request;
  if (!request) return "Message the agent";
  if (request.allowFreeform !== false) return "Answer the agent";
  return request.kind === "approval"
    ? "Approve or deny the request above"
    : "Choose an answer above";
}

function Conversation({
  sessionId,
  signal,
  connected,
  saved,
  replace,
}: ChatProps & {
  saved: SessionSnapshot | null;
  replace: (conversationId: string) => Promise<void>;
}) {
  const [failure, setFailure] = useState<string>();
  const report = useCallback((error: unknown) => {
    setFailure(error instanceof Error ? error.message : "The agent request failed.");
  }, []);
  // Eve can no longer continue this conversation, such as one stranded by an
  // upgrade or ended, so start the session's thread afresh.
  const onLost = useCallback(
    (conversationId: string) => {
      replace(conversationId).catch((error: unknown) => {
        setFailure(error instanceof Error ? error.message : "The agent request failed.");
      });
    },
    [replace],
  );
  const control = useAgentControlHandle();
  const agent = useAgentSession(sessionId, saved, signal, onLost, control);
  const [draft, setDraft] = useState("");
  const transcript = useRef<HTMLDivElement>(null);
  const pending = openInteractions(agent.view).filter((item) => item.answer === undefined);
  // A question answered only with its buttons, such as approving a removal, takes no message.
  const choosing = pending[0]?.request.allowFreeform === false;
  // Ending the conversation for New conversation is neither a run nor a time to send.
  const [restarting, setRestarting] = useState(false);
  const busy = agent.status !== "idle" || restarting;
  // Catching up on a saved conversation blocks sending but is not work to stop.
  const running = !restarting && (agent.status === "busy" || activeTurn(agent.view) !== undefined);
  const conversationId = agent.session?.sessionId;

  /**
   * End this conversation in Eve, then start the session's thread clean. When it
   * cannot be ended, the thread stays, so the user can try again; releasing it
   * would leave a conversation no one can reach running for good.
   */
  async function startOver(id: string) {
    setRestarting(true);
    try {
      await agent.store.end().catch((error: unknown) => {
        if (!isLostConversation(error)) throw error;
      });
      await replace(id);
    } finally {
      setRestarting(false);
    }
  }

  // Stop in the browser's control banner stops this run while it holds control,
  // and a settled or idle conversation gives back any panel lock it took.
  // Active runs that outlive this view keep lock and Stop ownership in `useAgentSession`.
  useEffect(() => {
    if (!running) return;
    return control.onStop(() => {
      agent.store.cancel().catch(report);
    });
  }, [running, control, agent.store, report]);
  useEffect(() => {
    if (!running && agent.status !== "resuming") control.release("panel");
  }, [running, agent.status, control]);

  // Switching sessions or leaving the page stops a run, so ask first.
  useHoldSession(
    running ? "Your agent is still working. Switching sessions will stop it." : undefined,
  );
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  useEffect(() => {
    const element = transcript.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [agent.messages]);

  async function submitMessage() {
    const message = draft.trim();
    if (!message || busy || choosing || !connected || signal.aborted) return;
    setFailure(undefined);
    setDraft("");
    try {
      const question = pending[0];
      if (question) {
        await agent.store.send({
          answers: [{ interactionId: question.interactionId, text: message }],
        });
      } else {
        await agent.store.send({ message });
      }
    } catch (error) {
      setDraft(message);
      report(error);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitMessage().catch(report);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitMessage().catch(report);
    }
  }

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Box
        ref={transcript}
        role="log"
        aria-label="Agent conversation"
        sx={{ overflow: "auto", flex: 1, minHeight: 0 }}
      >
        {agent.messages.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            Ask the agent to navigate, inspect or add tracks, sort tracks, tag metadata, or export
            an image.
          </Typography>
        )}
        {agent.messages.map((message) => (
          <Box key={message.id} sx={{ mb: 2 }}>
            <Typography variant="caption" fontWeight="bold" component="div" sx={{ mb: 0.5 }}>
              {message.role === "user" ? "You" : "Agent"}
            </Typography>
            {message.parts.map((part) => {
              if (part.type === "text") {
                return (
                  <Typography
                    key={part.id ?? `${message.id}:${part.text}`}
                    variant="body2"
                    sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {part.text}
                  </Typography>
                );
              }
              if (part.type === "tool") {
                return (
                  <Typography
                    key={part.callId}
                    variant="caption"
                    component="p"
                    color="text.secondary"
                    sx={{ my: 0.5 }}
                  >
                    {part.label}: {part.state}
                    {part.error ? ` — ${part.error.message}` : ""}
                  </Typography>
                );
              }
              return null;
            })}
          </Box>
        ))}
      </Box>

      {pending.map(({ interactionId, request }) => (
        <Stack key={interactionId} spacing={1}>
          <Typography variant="body2">{request.prompt}</Typography>
          {request.options && request.options.length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {request.options.map((option) => (
                <Button
                  key={option.id}
                  size="small"
                  variant="secondary"
                  disabled={busy || !connected}
                  onClick={() => {
                    setFailure(undefined);
                    agent.store
                      .send({ answers: [{ interactionId, optionId: option.id }] })
                      .catch(report);
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </Stack>
          )}
        </Stack>
      ))}

      {(failure || agent.error) && (
        <InlineAlert severity="error">{failure ?? agent.error?.message}</InlineAlert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <TextField
          label={messageLabel(pending)}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!connected || busy || choosing}
          multiline
          minRows={2}
          maxRows={5}
        />
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
          <Button
            type="submit"
            size="small"
            variant="primary"
            disabled={!connected || busy || choosing || !draft.trim()}
          >
            Send
          </Button>
          {running && (
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setFailure(undefined);
                control.release("panel");
                agent.store.cancel().catch(report);
              }}
            >
              Stop
            </Button>
          )}
          {running && <StatusMessage message="Working…" />}
          {conversationId && !busy && !running && (
            <Button
              size="small"
              sx={{ ml: "auto" }}
              onClick={() => {
                setFailure(undefined);
                startOver(conversationId).catch(report);
              }}
            >
              New conversation
            </Button>
          )}
        </Stack>
      </Box>
    </Stack>
  );
}
