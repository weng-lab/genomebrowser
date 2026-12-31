"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createStore, useStore } from "zustand";
import { useNotifications, type Notifications } from "../../shared/ui/notifications";
import { createCollectionsClient } from "./client";
import {
  createCollectionsStore,
  type CollectionsState,
  type CollectionsStore,
} from "./collectionsStore";

function noticeMessage(message: string, assembly: string, visibleAssembly: string | undefined) {
  return assembly === visibleAssembly ? message : `${assembly} · ${message}`;
}

/** The tab's collections stores, one per assembly, made when a view first asks for one. */
function createRegistry(notify: Notifications) {
  let visibleAssembly: string | undefined;
  const client = createCollectionsClient();
  const stores = new Map<string, CollectionsStore>();
  // A collection keeps its assembly while it is being deleted and throughout the Undo offer.
  const locations = new Map<string, string>();
  // A mixed import can report one result per assembly. Show each with its own Undo.
  const notices = createStore<Pick<CollectionsState, "assembly" | "notice" | "undo" | "dismiss">[]>(
    () => [],
  );
  return {
    notices,
    showAssembly(assembly: string) {
      visibleAssembly = assembly;
      return () => {
        visibleAssembly = undefined;
      };
    },
    /**
     * What the settings forms of collections' tracks left unfinished when they closed, such as a
     * new file being checked, kept across the workspace's pages as the edits are.
     */
    pendingSettings: new Map<string, unknown>(),
    knownAssembly: (id: string) => locations.get(id),
    assemblyOf: client.assemblyOf,
    get(assembly: string) {
      let store = stores.get(assembly);
      if (!store) {
        store = createCollectionsStore({ client, assembly });
        stores.set(assembly, store);
        store.subscribe((state, previous) => {
          if (state.collections !== previous.collections) {
            for (const { id } of state.collections) locations.set(id, assembly);
          }
          const { notice, undo, dismiss } = state;
          if (notice === previous.notice) return;
          // Report completed operations once, even if their page closed during the request.
          if (notice && !notice.undoable) {
            notify[notice.severity](noticeMessage(notice.message, assembly, visibleAssembly));
          }
          if (!notice?.undoable && !previous.notice?.undoable) return;
          notices.setState((pending) => {
            const others = pending.filter((item) => item.assembly !== assembly);
            return notice?.undoable ? [...others, { assembly, notice, undo, dismiss }] : others;
          }, true);
        });
      }
      return store;
    },
    /**
     * List the user's collections again in every store that has listed them, and Recently deleted
     * where a view has listed it, as after a change made outside the tab, such as by an agent.
     */
    refreshAll() {
      for (const store of stores.values()) {
        const { status, load, trash, loadTrash } = store.getState();
        // oxlint-disable-next-line typescript/no-floating-promises -- `load` reports failures in `status` and always resolves.
        if (status !== "idle") void load();
        // oxlint-disable-next-line typescript/no-floating-promises -- `loadTrash` reports failures in `trash` and always resolves.
        if (trash.status !== "idle") void loadTrash();
      }
    },
    /** Whether any track has an edit that isn't saved, which leaving the page would lose. */
    hasUnsavedEdits: () =>
      [...stores.values()].some((store) => Object.keys(store.getState().edits).length > 0),
  };
}

const RegistryContext = createContext<ReturnType<typeof createRegistry> | null>(null);
const ScopeContext = createContext<CollectionsStore | null>(null);

/**
 * Owns the user's collections across the workspace's pages, so every view of an assembly shares
 * them.
 */
export function CollectionsProvider({ children }: { children: ReactNode }) {
  const notify = useNotifications();
  const [registry] = useState(() => createRegistry(notify));
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (registry.hasUnsavedEdits()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [registry]);
  return <RegistryContext value={registry}>{children}</RegistryContext>;
}

/**
 * Shows the collections of one assembly to the views inside. The Collections page chooses the
 * assembly; the browser passes the open session's.
 */
export function CollectionsScope({
  assembly,
  children,
}: {
  assembly: string;
  children: ReactNode;
}) {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("CollectionsScope must be used within CollectionsProvider");
  return <ScopeContext value={registry.get(assembly)}>{children}</ScopeContext>;
}

/**
 * Lists the user's collections again in every view that shows them, as after a change made
 * outside the tab. The function stays the same across renders.
 */
export function useRefreshCollections(): () => void {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("useRefreshCollections must be used within CollectionsProvider");
  return registry.refreshAll;
}

/** What the settings forms of collections' tracks left unfinished, for `TrackSettingsScope`. */
export function usePendingSettings(): Map<string, unknown> {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("usePendingSettings must be used within CollectionsProvider");
  return registry.pendingSettings;
}

/** Select collections state or operations. Select single values so unrelated changes do not render. */
export function useCollections<T>(selector: (state: CollectionsState) => T): T {
  const store = useContext(ScopeContext);
  if (!store) throw new Error("useCollections must be used within CollectionsScope");
  return useStore(store, selector);
}

/** The next Undo offer across the tab's assemblies, with the actions of the store that sent it. */
export function useCollectionNotice() {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("Missing CollectionsProvider");
  const assembly = useCollections((state) => state.assembly);
  useEffect(() => registry.showAssembly(assembly), [registry, assembly]);
  const current = useStore(registry.notices, (pending) => pending[0]);
  if (!current?.notice) return;
  const { notice, undo, dismiss } = current;
  return {
    ...notice,
    message: noticeMessage(notice.message, current.assembly, assembly),
    undo,
    dismiss,
  };
}

/** The destinations of a mixed import, subscribed only to the assemblies it contains. */
export function useCollectionDestinations(assemblies: readonly string[]) {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("Missing CollectionsProvider");
  const sources = useMemo(() => {
    const stores = assemblies.map((id) => registry.get(id));
    let states = stores.map((store) => store.getState());
    return {
      subscribe(notify: () => void) {
        const unsubscribe = stores.map((store) => store.subscribe(notify));
        return () => unsubscribe.forEach((stop) => stop());
      },
      snapshot() {
        if (stores.some((store, index) => store.getState() !== states[index]))
          states = stores.map((store) => store.getState());
        return states;
      },
    };
  }, [registry, assemblies]);
  const states = useSyncExternalStore(sources.subscribe, sources.snapshot, sources.snapshot);
  useEffect(() => {
    for (const state of states) {
      // oxlint-disable-next-line typescript/no-floating-promises -- load reports failures in status and always resolves.
      if (state.status === "idle") void state.load({ joinInFlight: true });
    }
  }, [states]);
  return states;
}

/** A bare bookmark needs a lookup only if the preferred assembly's list misses the ID. */
export function useCollectionAssembly(id: string | undefined, preferred: string) {
  const registry = useContext(RegistryContext);
  if (!registry) throw new Error("Missing CollectionsProvider");
  const status = useStore(registry.get(preferred), (state) => state.status);
  const known = id && registry.knownAssembly(id);
  const [result, setResult] = useState<{ id: string; assembly?: string }>();
  useEffect(() => {
    if (!id || known || status !== "ready") return;
    const controller = new AbortController();
    registry.assemblyOf(id, controller.signal).then(
      ({ assembly }) => {
        if (!controller.signal.aborted) setResult({ id, assembly });
      },
      () => {
        if (!controller.signal.aborted) setResult({ id });
      },
    );
    return () => controller.abort();
  }, [registry, id, known, status]);
  return known ?? (result?.id === id ? result?.assembly : undefined);
}
