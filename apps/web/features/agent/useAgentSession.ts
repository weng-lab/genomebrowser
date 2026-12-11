"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SessionStore } from "eve/client";
import type { SessionSnapshot, SessionStoreSnapshot } from "eve/client";
import { activeTurn } from "eve/events";
import type { AgentControl } from "../mcp/agentControl";
import { isLostConversation } from "./useAgentThread";

/** How long an unmounted panel keeps its stream open for Stop to reach a turn that is starting. */
const stopWaitMs = 10_000;

function isRunActive(snapshot: SessionStoreSnapshot) {
  if (snapshot.error && isLostConversation(snapshot.error)) {
    return false;
  }
  return snapshot.status === "busy" || activeTurn(snapshot.view) !== undefined;
}

/**
 * The Eve conversation of `sessionId`'s agent thread: `saved` continues it from
 * what Eve already held, and null starts the thread with the next message.
 * Work runs for as long as the browser session stays open, even while the panel
 * is not shown: when `signal` aborts, active work is cancelled, and observation
 * stays open until that settles, within a bound, so pending submissions are not
 * stranded. When the view unmounts mid-run on an open session, observation and
 * panel lock/Stop ownership stay alive until the run settles or `signal` aborts.
 * `onLost` hears of a conversation Eve can no longer continue.
 */
export function useAgentSession(
  sessionId: string,
  saved: SessionSnapshot | null,
  signal: AbortSignal,
  onLost: (conversationId: string) => void,
  control?: AgentControl,
) {
  const [store] = useState(
    () =>
      new SessionStore({
        headers: { "x-genomebrowser-session-id": sessionId },
        ...(saved && { initialEvents: saved.events, initialSession: saved.session }),
      }),
  );
  // A saved conversation reads as resuming from the first render, before its catch-up starts.
  const [resumed, setResumed] = useState(!saved);
  const caughtUp = useCallback(() => setResumed(true), []);
  const subscribe = useCallback((notify: () => void) => store.subscribe(notify), [store]);
  const snapshot = useSyncExternalStore(
    subscribe,
    () => store.snapshot,
    () => store.snapshot,
  );
  // If StrictMode re-runs the effect on the same store after a detached handoff,
  // reclaim ownership without interrupting the stream or releasing the active lock.
  const handoff = useRef<() => void>(undefined);

  useEffect(() => {
    store.setCallbacks({
      onError(error) {
        const conversationId = store.snapshot.session?.sessionId;
        if (conversationId && isLostConversation(error)) {
          onLost(conversationId);
        }
      },
    });
    return () => store.setCallbacks({});
  }, [store, onLost]);

  // The cleanup always releases the observation, at once or after an active run / pending cancel settles.
  // react-doctor-disable-next-line react-doctor/effect-needs-cleanup
  useEffect(() => {
    const release = store.observe();
    handoff.current?.();
    handoff.current = undefined;
    // Follow the saved conversation from where its snapshot ended; failures surface
    // through the store's `error`. Catching up again after a remount is safe.
    if (saved) {
      store.resume().then(caughtUp, caughtUp);
    }
    let stopping: Promise<unknown> | undefined;
    const stop = () => {
      // Only a turn that is running or being submitted is work to cancel.
      if (!isRunActive(store.snapshot)) {
        return;
      }
      stopping ??= store.cancel().catch((error: unknown) => {
        console.error("Could not cancel the browser agent session.", error);
      });
    };
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) {
      stop();
    }
    return () => {
      const detachAfterCancel = (pending: Promise<unknown>) => {
        // cancel() may await a pending send's acceptance and turn.started event.
        // Detaching first aborts that wait and leaves server work running, so keep
        // observing until it settles, but no longer than the bound.
        const bound = setTimeout(release, stopWaitMs);
        pending
          .finally(() => {
            clearTimeout(bound);
            release();
          })
          .catch(() => {});
      };

      if (stopping) {
        signal.removeEventListener("abort", stop);
        control?.release("panel");
        detachAfterCancel(stopping);
        return;
      }

      if (!signal.aborted && isRunActive(store.snapshot)) {
        const unregisterStop = control?.onStop(() => {
          store.cancel().catch((error: unknown) => {
            console.error("Could not cancel the browser agent session.", error);
          });
        });
        let finished = false;
        const finish = (releaseControl: boolean) => {
          if (finished) {
            return;
          }
          finished = true;
          unsubscribe();
          signal.removeEventListener("abort", onAbort);
          unregisterStop?.();
          if (releaseControl) {
            control?.release("panel");
          }
          if (stopping) {
            detachAfterCancel(stopping);
          } else {
            release();
          }
        };
        const onAbort = () => {
          stop();
          finish(true);
        };
        const unsubscribe = store.subscribe(() => {
          if (!isRunActive(store.snapshot)) {
            finish(true);
          }
        });
        signal.removeEventListener("abort", stop);
        signal.addEventListener("abort", onAbort, { once: true });
        handoff.current = () => finish(false);
        return;
      }

      signal.removeEventListener("abort", stop);
      control?.release("panel");
      release();
    };
  }, [store, saved, signal, caughtUp, control]);

  return { ...snapshot, status: resumed ? snapshot.status : ("resuming" as const), store };
}
