"use client";

import { useEffect, useState, type ReactNode } from "react";
import { supportedAssemblies } from "../assemblies/assemblies";
import { useSession, useSessionStore } from "../sessions/SessionProvider";
import { createCollectionsClient } from "./client";
import { createCollectionsStore } from "./collectionsStore";
import { CollectionsNotice } from "./components/CollectionsNotice";
import { CollectionsContext } from "./useCollections";

/**
 * Owns the user's saved tracks and collections for the open session's assembly, or the first
 * supported one while no session is open, across the workspace's pages. Views list them with
 * `load` when they first show.
 */
export function CollectionsProvider({ children }: { children: ReactNode }) {
  const assembly =
    useSession(({ active }) => active?.stores.useBrowserStore.getState().assembly.id) ??
    supportedAssemblies[0].id;
  // A new assembly starts afresh, as its tracks and collections are separate.
  return (
    <AssemblyCollections key={assembly} assembly={assembly}>
      {children}
    </AssemblyCollections>
  );
}

function AssemblyCollections({ assembly, children }: { assembly: string; children: ReactNode }) {
  const sessions = useSessionStore();
  const [{ store, start }] = useState(() =>
    createCollectionsStore({
      client: createCollectionsClient(),
      assembly,
      openSession() {
        const active = sessions.getState().active;
        return active && { id: active.id, name: active.name, stores: active.stores };
      },
      async createSession(name) {
        const before = sessions.getState().active?.id;
        await sessions.getState().create({ name, assembly });
        const after = sessions.getState().active?.id;
        return after !== before ? after : undefined;
      },
    }),
  );
  useEffect(() => start(), [start]);
  return (
    <CollectionsContext value={store}>
      {children}
      {/* Here rather than in a page, so it outlasts the view the operation came from. */}
      <CollectionsNotice />
    </CollectionsContext>
  );
}
