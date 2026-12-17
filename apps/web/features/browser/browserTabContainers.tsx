"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

/**
 * What a tab the browser renders into shows: a track's settings, a track set's, or a track's
 * selected feature details. Each kind's IDs are separate.
 */
export type ContainerKind = "track" | "trackSet" | "featureDetails";

type Containers = Readonly<Record<ContainerKind, ReadonlyMap<string, Element>>>;
type Register = (kind: ContainerKind, id: string, element: Element | null) => void;

const NO_CONTAINERS: Containers = {
  track: new Map(),
  trackSet: new Map(),
  featureDetails: new Map(),
};

const ContainersContext = createContext<Containers | null>(null);
const RegisterContext = createContext<Register | null>(null);

/**
 * Holds the elements that open tabs show the browser's content in, by kind and ID: settings for
 * tracks and track sets, and a track's selected feature details, so the browser view can hand
 * them to `GenomeBrowser`'s `trackSettings`, `trackSetSettings`, and `featureDetails`. Opening
 * or closing a tab renders only the browser view, not the page.
 */
export function BrowserTabContainersProvider({ children }: { children: ReactNode }) {
  const [containers, setContainers] = useState<Containers>(NO_CONTAINERS);
  const register = useCallback<Register>(
    (kind, id, element) =>
      setContainers((current) => {
        const next = new Map(current[kind]);
        if (element) next.set(id, element);
        else next.delete(id);
        return { ...current, [kind]: next };
      }),
    [],
  );
  return (
    <RegisterContext value={register}>
      <ContainersContext value={containers}>{children}</ContainersContext>
    </RegisterContext>
  );
}

/** The elements to show browser content in, by kind, for `GenomeBrowser`'s hosts. */
export function useBrowserTabContainers() {
  const containers = useContext(ContainersContext);
  if (!containers)
    throw new Error("useBrowserTabContainers must be used inside BrowserTabContainersProvider.");
  return containers;
}

/** A ref for the element a tab shows `kind` content for `id`, a track or track set, in. */
export function useBrowserTabContainer(kind: ContainerKind, id: string) {
  const register = useContext(RegisterContext);
  if (!register)
    throw new Error("useBrowserTabContainer must be used inside BrowserTabContainersProvider.");
  return useCallback(
    (element: HTMLElement) => {
      register(kind, id, element);
      return () => register(kind, id, null);
    },
    [register, kind, id],
  );
}
