"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Register = (trackId: string, element: Element | null) => void;

const ContainersContext = createContext<ReadonlyMap<string, Element> | null>(null);
const RegisterContext = createContext<Register | null>(null);

/**
 * Holds the elements that open track settings tabs show the browser's settings in, by track
 * ID, so the browser view can hand them to `GenomeBrowser`'s `trackSettings`. Opening or
 * closing a tab renders only the browser view, not the page.
 */
export function TrackSettingsContainersProvider({ children }: { children: ReactNode }) {
  const [containers, setContainers] = useState<ReadonlyMap<string, Element>>(() => new Map());
  const register = useCallback<Register>(
    (trackId, element) =>
      setContainers((current) => {
        const next = new Map(current);
        if (element) next.set(trackId, element);
        else next.delete(trackId);
        return next;
      }),
    [],
  );
  return (
    <RegisterContext value={register}>
      <ContainersContext value={containers}>{children}</ContainersContext>
    </RegisterContext>
  );
}

/** The elements to show each track's settings in, for `GenomeBrowser`'s `trackSettings`. */
export function useTrackSettingsContainers() {
  const containers = useContext(ContainersContext);
  if (!containers)
    throw new Error(
      "useTrackSettingsContainers must be used inside TrackSettingsContainersProvider.",
    );
  return containers;
}

/** A ref for the element a tab shows `trackId`'s settings in, while it is mounted. */
export function useTrackSettingsContainer(trackId: string) {
  const register = useContext(RegisterContext);
  if (!register)
    throw new Error(
      "useTrackSettingsContainer must be used inside TrackSettingsContainersProvider.",
    );
  return useCallback(
    (element: HTMLElement) => {
      register(trackId, element);
      return () => register(trackId, null);
    },
    [register, trackId],
  );
}
