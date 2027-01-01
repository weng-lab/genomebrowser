"use client";

import { useEffect, useId, useRef, useState } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { SelectField, type SelectOption } from "../../../shared/ui/SelectField";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import {
  AccountSettingsError,
  requestAccountSettings,
  type AgentRemovals,
} from "../../account/settings";

const options: readonly SelectOption<AgentRemovals>[] = [
  { value: "ask", label: "Ask me" },
  { value: "allow", label: "Allow" },
  { value: "never", label: "Never" },
];

const explanations: Record<AgentRemovals, string> = {
  ask: "AI Assist asks you before each removal. Agents connected another way can't remove anything.",
  allow:
    "Agents remove without asking. What they remove from collections waits in Recently deleted; tracks removed from a session can only be added again.",
  never: "Agents can't remove anything.",
};

type State =
  | { status: "loading" | "signed-out" }
  | { status: "saved"; saved: AgentRemovals; error?: string }
  | { status: "saving"; saved: AgentRemovals; choice: AgentRemovals }
  | { status: "unavailable"; error: string };

const message = (error: unknown) =>
  error instanceof AccountSettingsError ? error.message : "Account settings are unavailable";

/**
 * The account's Agent removals setting: whether agents may remove session tracks, collection
 * tracks, and collections, and whether AI Assist asks first. A choice saves at once.
 */
export function AgentRemovalsSetting() {
  const heading = useId();
  const description = useId();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // The save in flight, so leaving the page stops it.
  const saving = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    requestAccountSettings(controller.signal)
      .then(({ agentRemovals }) => setState({ status: "saved", saved: agentRemovals }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AccountSettingsError && error.code === "UNAUTHENTICATED")
          setState({ status: "signed-out" });
        else setState({ status: "unavailable", error: message(error) });
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => () => saving.current?.abort(), []);

  function choose(choice: AgentRemovals) {
    if (state.status !== "saved" || choice === state.saved) return;
    const { saved } = state;
    const controller = new AbortController();
    saving.current = controller;
    setState({ status: "saving", saved, choice });
    requestAccountSettings(controller.signal, { agentRemovals: choice })
      .then(({ agentRemovals }) => {
        if (!controller.signal.aborted) setState({ status: "saved", saved: agentRemovals });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({ status: "saved", saved, error: `Not saved. ${message(error)}` });
      })
      .finally(() => {
        if (saving.current === controller) saving.current = undefined;
      });
  }

  const value =
    state.status === "saving" ? state.choice : state.status === "saved" ? state.saved : "ask";
  const status = {
    loading: "Loading…",
    saving: "Saving…",
    saved: "",
    "signed-out": "Sign in to choose what agents may remove.",
    unavailable: "",
  }[state.status];
  const error = "error" in state ? state.error : undefined;

  return (
    <Box
      component="section"
      aria-labelledby={heading}
      aria-describedby={description}
      sx={{ p: 1, mt: 2 }}
    >
      <Typography id={heading} variant="subtitle2" component="h2">
        Agent removals
      </Typography>
      <Typography
        id={description}
        variant="body2"
        color="text.secondary"
        sx={{ mt: 0.75, mb: 1.5 }}
      >
        Whether agents may remove tracks from your sessions and collections, and delete collections.
      </Typography>
      <SelectField
        label="When an agent removes something"
        value={value}
        options={options}
        onChange={choose}
        disabled={state.status !== "saved"}
        helperText={
          state.status === "saved" || state.status === "saving" ? explanations[value] : ""
        }
        sx={{ maxWidth: 360 }}
      />
      {status && <StatusMessage message={status} />}
      {error && (
        <InlineAlert
          severity="error"
          sx={{ mt: 1 }}
          actionLabel={state.status === "unavailable" ? "Retry" : undefined}
          onAction={
            state.status === "unavailable"
              ? () => {
                  setState({ status: "loading" });
                  setAttempt((value) => value + 1);
                }
              : undefined
          }
        >
          {error}
        </InlineAlert>
      )}
    </Box>
  );
}
