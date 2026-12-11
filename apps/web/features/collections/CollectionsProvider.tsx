"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useStore } from "zustand";
import { createCollectionsClient } from "./client";
import { createCollectionsStore } from "./collectionsStore";
import type { CollectionsState, CollectionsStore } from "./collectionsStore";

/** The tab's collections stores, one per assembly, made when a view first asks for one. */
function createRegistry() {
  const client = createCollectionsClient();
  const stores = new Map<string, CollectionsStore>();
  return {
    get(assembly: string) {
      let store = stores.get(assembly);
      if (!store) {
        store = createCollectionsStore({ client, assembly });
        stores.set(assembly, store);
      }
      return store;
    },
    /** Confirm every waiting deletion. The requests outlive a closing page. */
    confirmAll: () => {
      for (const store of stores.values()) {
        // oxlint-disable-next-line typescript/no-floating-promises -- Operations report failures in `notice` and always resolve.
        void store.getState().dismiss({ keepalive: true });
      }
    },
  };
}

const RegistryContext = createContext<ReturnType<typeof createRegistry> | null>(null);
const ScopeContext = createContext<CollectionsStore | null>(null);

/**
 * Owns the user's collections across the workspace's pages, so every view of an assembly shares
 * them. Deletions waiting on Undo are confirmed when the page is hidden or closes.
 */
export function CollectionsProvider({ children }: { children: ReactNode }) {
  const [registry] = useState(createRegistry);
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") {
        registry.confirmAll();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", registry.confirmAll);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", registry.confirmAll);
      registry.confirmAll();
    };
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
  if (!registry) {
    throw new Error("CollectionsScope must be used within CollectionsProvider");
  }
  return <ScopeContext value={registry.get(assembly)}>{children}</ScopeContext>;
}

/** Select collections state or operations. Select single values so unrelated changes do not render. */
export function useCollections<T>(selector: (state: CollectionsState) => T): T {
  const store = useContext(ScopeContext);
  if (!store) {
    throw new Error("useCollections must be used within CollectionsScope");
  }
  return useStore(store, selector);
}
