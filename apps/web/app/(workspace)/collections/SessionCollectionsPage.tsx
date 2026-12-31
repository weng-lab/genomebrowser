"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import {
  assemblyDefinition,
  supportedAssemblies,
} from "../../../features/browser/assemblyDefinitions";
import { useCollectionAssembly } from "../../../features/collections/CollectionsProvider";
import { libraryCollections } from "../../../features/collections/library";
import { CollectionsPage } from "../../../features/collections/components/CollectionsPage";
import { pathView, viewPath } from "../../../features/collections/routes";
import { useAgentControl } from "../../../features/mcp/RemoteControlProvider";
import { useSession } from "../../../features/sessions/SessionProvider";

/**
 * Browse the assembly named by a collection link or the switcher, defaulting to the open
 * session's assembly, or the first supported assembly without a session. The URL names what the page shows, so Back, reloads, and links
 * reach it, and `?search=` starts it searched, as the Tracks panel's links do.
 */
export function SessionCollectionsPage() {
  const pathname = usePathname();
  const router = useRouter();
  const view = useMemo(() => pathView(pathname), [pathname]);
  const params = useSearchParams();
  const initialSearch = params.get("search") ?? undefined;
  const requested = assemblyDefinition(params.get("assembly") ?? "")?.assembly.id;
  const libraryAssembly =
    view.kind === "libraryCollection"
      ? libraryCollections().find(({ id }) => id === view.id)?.assembly
      : undefined;
  const trackStore = useSession(({ active }) => active?.stores.useTrackStore);
  const signal = useSession(({ active }) => active?.signal);
  const { held, control } = useAgentControl();
  const sessionAssembly = useSession(
    ({ active }) => active?.stores.useBrowserStore.getState().assembly.id,
  );
  const fallback = sessionAssembly ?? supportedAssemblies[0].id;
  const preferred = requested ?? fallback;
  const own = useCollectionAssembly(view.kind === "collection" ? view.id : undefined, preferred);
  const assembly = libraryAssembly ?? assemblyDefinition(own ?? "")?.assembly.id ?? preferred;
  const session = useMemo(
    () =>
      trackStore && signal && sessionAssembly
        ? { trackStore, signal, assembly: sessionAssembly, locked: held, isLocked: control.held }
        : undefined,
    [trackStore, signal, sessionAssembly, held, control],
  );
  return (
    <CollectionsPage
      assembly={assembly}
      session={session}
      view={view}
      initialSearch={initialSearch}
      onAssembly={(next) => {
        const root = view.kind.startsWith("library") ? "library" : "mine";
        router.push(`${viewPath({ kind: root })}?assembly=${encodeURIComponent(next)}`);
      }}
      onSelect={(next) => {
        const path = viewPath(next);
        if (path !== pathname)
          router.push(
            assembly === fallback && next.kind !== "collection"
              ? path
              : `${path}?assembly=${encodeURIComponent(assembly)}`,
          );
      }}
    />
  );
}
