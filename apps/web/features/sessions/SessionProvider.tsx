"use client";

import { useParams, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { UndoSnackbar } from "../../shared/ui/UndoSnackbar";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { createRulerStores, createStores } from "../browser/assemblies";
import { sessionIdSchema } from "./schema";
import { createSession, type SessionState, type SessionStore } from "./session";
import { rememberShownSession, showsSessionInUrl, takeShownSession } from "./shownSession";
import { createSessionTransport } from "./transport";

const SessionContext = createContext<SessionStore | null>(null);

// Outside a SessionProvider there is no session switch to hold back.
const HoldContext = createContext<(reason: string | undefined) => void>(() => {});

/**
 * Owns saved sessions and the open session for as long as the workspace stays
 * mounted for one account, across its pages. A session URL opens that session,
 * whether it was typed, linked, or reached through history. A page without one
 * opens the session the tab showed before it loaded, such as before a reload,
 * if it is still saved. While the open session is held, the user confirms before
 * another one replaces it, however that was requested: a session URL, a new
 * session, or a copy.
 */
export function SessionProvider({
  addStartingTracks,
  children,
}: {
  /**
   * Adds the tracks the account's new sessions start with to a new session's track store, which
   * holds only the ruler. The app passes it in, as they are a collection's. Resolves a message to
   * show when it leaves any out, and rejects with one when it can't add them. The first one given
   * is used.
   */
  addStartingTracks: (
    trackStore: TrackStoreInstance,
    assembly: string,
    signal: AbortSignal,
  ) => Promise<string | undefined>;
  children: ReactNode;
}) {
  const router = useRouter();
  // Why the open session should not be replaced without asking, while something holds it.
  const hold = useRef<string | undefined>(undefined);
  const setHold = useCallback((reason: string | undefined) => {
    hold.current = reason;
  }, []);
  // The newest request to replace a held session, waiting for the user's choice.
  const waiting = useRef<((replace: boolean) => void) | undefined>(undefined);
  const [prompt, setPrompt] = useState<string>();
  const [session] = useState(() =>
    createSession({
      transport: createSessionTransport(),
      createStores,
      async startStores(assembly, signal) {
        const stores = createRulerStores(assembly);
        if (!stores) return undefined;
        return { stores, warning: await addStartingTracks(stores.useTrackStore, assembly, signal) };
      },
      navigation: {
        show(id) {
          // Pages without a session, such as Settings, keep their URL.
          const { pathname } = window.location;
          if (!showsSessionInUrl(pathname)) return;
          const href = id ? `/browser/${id}` : "/browser";
          if (pathname !== href) router.replace(href);
        },
      },
      confirmReplace() {
        const reason = hold.current;
        // The session store drops an older request once a newer one arrives, asked or not.
        waiting.current?.(false);
        waiting.current = undefined;
        if (!reason) {
          setPrompt(undefined);
          return undefined;
        }
        setPrompt(reason);
        return new Promise<boolean>((resolve) => {
          waiting.current = resolve;
        });
      },
    }),
  );
  const { sessionId } = useParams<{ sessionId?: string }>();
  const requested = sessionIdSchema.safeParse(sessionId).success ? sessionId : undefined;
  const listed = useStore(session.store, (state) => state.status === "ready");
  // The session handed off from the previous load of this tab, taken once on mount so storage
  // stays empty while the tab is open; `null` until taken, then cleared once handled.
  const restored = useRef<string | undefined | null>(null);
  // Whether this load has had its one chance to open the session the tab showed before.
  const reopened = useRef(false);

  useEffect(() => session.start(), [session]);
  useEffect(() => {
    if (restored.current === null) restored.current = takeShownSession();
    const save = () => {
      const { active, pending } = session.store.getState();
      const id =
        active?.id ??
        (pending?.operation === "open" ? pending.id : undefined) ??
        restored.current ??
        undefined;
      rememberShownSession(id);
    };
    const clear = (event: PageTransitionEvent) => {
      if (event.persisted) rememberShownSession(undefined);
    };
    window.addEventListener("pagehide", save);
    window.addEventListener("pageshow", clear);
    return () => {
      window.removeEventListener("pagehide", save);
      window.removeEventListener("pageshow", clear);
    };
  }, [session]);
  // Once sessions are listed, so one deleted since is left closed rather than failing to open.
  useEffect(() => {
    if (!listed || reopened.current) return;
    reopened.current = true;
    const id = restored.current === null ? takeShownSession() : restored.current;
    restored.current = undefined;
    const { active, pending, sessions, open } = session.store.getState();
    // The session in the URL, or one already open or opening, comes first.
    if (!id || requested || active || pending) return;
    if (!sessions.some((saved) => saved.id === id)) return;
    // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
    void open(id);
  }, [session, listed, requested]);
  /** Give the waiting request the user's choice. Told to stay, it restores the URL. */
  const answer = useCallback((replace: boolean) => {
    setPrompt(undefined);
    const resolve = waiting.current;
    waiting.current = undefined;
    resolve?.(replace);
  }, []);
  const stay = () => answer(false);

  useEffect(() => {
    if (!requested) return;
    // Returning to the open session's URL, as with Back, answers a question still open.
    if (requested === session.store.getState().active?.id) answer(false);
    // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
    void session.store.getState().open(requested);
  }, [session, requested, answer]);

  return (
    <SessionContext value={session.store}>
      <HoldContext value={setHold}>{children}</HoldContext>
      {/* Here rather than in a list, so it outlasts the menu or panel the deletion came from. */}
      <SessionDeleted />
      <ConfirmDialog
        open={prompt !== undefined}
        title="Switch sessions?"
        text={prompt}
        cancelLabel="Stay"
        confirmLabel="Switch"
        onConfirm={() => answer(true)}
        onClose={stay}
      />
    </SessionContext>
  );
}

/**
 * Offers to undo the latest deletion, of one session or many, which goes through once the
 * offer ends.
 */
function SessionDeleted() {
  // The deleted sessions name the offer: each deletion takes away different ones.
  const id = useSession(({ deleted }) => deleted?.map(({ id }) => id).join(" "));
  const message = useSession(({ deleted }) =>
    deleted?.length === 1 ? `Deleted ${deleted[0].name}` : `Deleted ${deleted?.length} sessions`,
  );
  const first = useSession(({ deleted }) => deleted?.[0].id);
  const undoDelete = useSession((state) => state.undoDelete);
  const confirmDelete = useSession((state) => state.confirmDelete);
  return (
    <UndoSnackbar
      id={id}
      message={message}
      onUndo={() => void undoDelete()}
      onClose={() => void confirmDelete()}
      // The first restored session's actions, where a listed session shows them.
      focusAfterUndo={() =>
        document.querySelector<HTMLElement>(`[data-session-actions="${first}"]`)
      }
    />
  );
}

/**
 * Ask before another session replaces the open one, for as long as `reason` is
 * set. `reason` tells the user what switching interrupts.
 */
export function useHoldSession(reason: string | undefined) {
  const setHold = useContext(HoldContext);
  useEffect(() => {
    if (!reason) return;
    setHold(reason);
    return () => setHold(undefined);
  }, [setHold, reason]);
}

function useSessionStore() {
  const store = useContext(SessionContext);
  if (!store) throw new Error("useSession must be used within SessionProvider");
  return store;
}

/** Select session state or operations. Select single values so unrelated changes do not render. */
export function useSession<T>(selector: (state: SessionState) => T): T {
  return useStore(useSessionStore(), selector);
}
