"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { composeCommandRunners } from "../../platform/commands";
import type { CommandRunner } from "../../platform/commands";
import type { SessionState } from "../sessions/session";
import { useSession } from "../sessions/SessionProvider";
import { createAgentControl } from "./agentControl";
import type { AgentControl } from "./agentControl";
import { createControlCommandRunner } from "./commands";
import { connectRemoteControl } from "./remoteControl";
import type { RemoteControlState } from "./remoteControl";
import { useRemoteControlPreference } from "./remoteControlPreference";
import type { RemoteControlPreference } from "./remoteControlPreference";

type RemoteControl = { state: RemoteControlState; preference: RemoteControlPreference };
type ActiveStores = NonNullable<SessionState["active"]>["stores"];

const RemoteControlContext = createContext<RemoteControl | null>(null);
const AgentControlContext = createContext<AgentControl | null>(null);

/**
 * Agent control through the app's MCP endpoint, allowed by the account's saved
 * preference, which new accounts start with on. While allowed, it attaches to
 * the active session once restored. It detaches as soon as that session is
 * replaced or closed, or can no longer save edits, or the preference turns off.
 * Sessions open and save without it. Mount it once per account.
 */
export function RemoteControlProvider({
  children,
  createCommandRunner,
}: {
  children: ReactNode;
  /** Feature-owned runner factory for browser commands acting on the active session's stores. */
  createCommandRunner: (stores: ActiveStores) => CommandRunner;
}) {
  const preference = useRemoteControlPreference();
  const enabled = preference.allowed;
  const [state, setState] = useState<RemoteControlState>("off");
  const id = useSession((session) => session.active?.id);
  const stores = useSession((session) => session.active?.stores);
  const signal = useSession((session) => session.active?.signal);
  const save = useSession((session) => session.active?.save);
  const [control] = useState(createAgentControl);
  const remoteControl = useMemo(() => ({ state, preference }), [state, preference]);
  // Keep the latest runner factory in a ref so changing its identity never tears down the SSE stream.
  const createCommandRunnerRef = useRef(createCommandRunner);
  useEffect(() => {
    createCommandRunnerRef.current = createCommandRunner;
  }, [createCommandRunner]);

  useEffect(() => {
    if (!enabled || !id || !stores || !signal || !save) {
      return;
    }
    const controlRunner = createControlCommandRunner(control);
    const disconnect = connectRemoteControl(
      `/api/sessions/${id}/commands`,
      (message, commandSignal) =>
        composeCommandRunners([controlRunner, createCommandRunnerRef.current(stores)])(message, {
          signal: commandSignal,
          save,
        }),
      signal,
      setState,
    );
    // The agent cannot act on a session it no longer reaches, so it holds nothing: not
    // once the session ends, even while it stays open, and not once this detaches.
    const release = () => control.release();
    signal.addEventListener("abort", release, { once: true });
    return () => {
      signal.removeEventListener("abort", release);
      disconnect();
      release();
    };
  }, [enabled, id, stores, signal, save, control]);

  return (
    <RemoteControlContext value={remoteControl}>
      <AgentControlContext value={control}>{children}</AgentControlContext>
    </RemoteControlContext>
  );
}

export function useRemoteControl() {
  const remoteControl = useContext(RemoteControlContext);
  if (!remoteControl) {
    throw new Error("RemoteControlProvider is required");
  }
  return remoteControl;
}

/**
 * Whether the agent holds the browser, whether taking control back also stops
 * its run, and the control it holds.
 */
export function useAgentControl() {
  const control = useAgentControlHandle();
  const held = useSyncExternalStore(control.subscribe, control.held, control.held);
  const stops = useSyncExternalStore(control.subscribe, control.stops, control.stops);
  return { held, stops, control };
}

// Outside the provider no agent reaches the browser, so control is never taken.
const unreached = createAgentControl();

/**
 * The agent's control, without following whether it is held, for code that only
 * releases or stops it. Outside `RemoteControlProvider` it is never held.
 */
export function useAgentControlHandle(): AgentControl {
  return useContext(AgentControlContext) ?? unreached;
}
