"use client";

import { useMemo } from "react";
import { supportedAssemblies } from "../../../features/browser/assemblies";
import { CollectionsPage } from "../../../features/collections/components/CollectionsPage";
import { useAgentControl } from "../../../features/mcp/RemoteControlProvider";
import { useSession } from "../../../features/sessions/SessionProvider";

/**
 * The Collections page for the open session: its assembly's collections, with the session to add
 * tracks to and remove them from, except while an agent has control of it. Without a session,
 * the first supported assembly's.
 */
export function SessionCollectionsPage() {
  const trackStore = useSession(({ active }) => active?.stores.useTrackStore);
  const signal = useSession(({ active }) => active?.signal);
  const { held } = useAgentControl();
  const assembly =
    useSession(({ active }) => active?.stores.useBrowserStore.getState().assembly.id) ??
    supportedAssemblies[0].id;
  const session = useMemo(
    () => (trackStore && signal ? { trackStore, signal, locked: held } : undefined),
    [trackStore, signal, held],
  );
  return <CollectionsPage assembly={assembly} session={session} />;
}
