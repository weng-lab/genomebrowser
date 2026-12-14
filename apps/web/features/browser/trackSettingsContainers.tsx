"use client";

import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";

/** What a settings tab shows: a track's settings or a track set's, whose IDs are separate. */
export type SettingsKind = "track" | "trackSet";

type Containers = Readonly<Record<SettingsKind, ReadonlyMap<string, Element>>>;
type Register = (kind: SettingsKind, id: string, element: Element | null) => void;

const NO_CONTAINERS: Containers = { track: new Map(), trackSet: new Map() };

const ContainersContext = createContext<Containers | null>(null);
const RegisterContext = createContext<Register | null>(null);

/**
 * Holds the elements that open settings tabs show the browser's settings in, for tracks and
 * for track sets, by ID, so the browser view can hand them to `GenomeBrowser`'s
 * `trackSettings` and `trackSetSettings`. Opening or closing a tab renders only the browser
 * view, not the page.
 */
export function TrackSettingsContainersProvider({ children }: { children: ReactNode }) {
  const [containers, setContainers] = useState<Containers>(NO_CONTAINERS);
  const register = useCallback<Register>(
    (kind, id, element) =>
      setContainers((current) => {
        const next = new Map(current[kind]);
        if (element) {
          next.set(id, element);
        } else {
          next.delete(id);
        }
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

/** The elements to show settings in, by kind, for `GenomeBrowser`'s settings hosts. */
export function useTrackSettingsContainers() {
  const containers = useContext(ContainersContext);
  if (!containers) {
    throw new Error(
      "useTrackSettingsContainers must be used inside TrackSettingsContainersProvider.",
    );
  }
  return containers;
}

/** A ref for the element a tab shows the settings of `id`, a track or track set, in. */
export function useTrackSettingsContainer(kind: SettingsKind, id: string) {
  const register = useContext(RegisterContext);
  if (!register) {
    throw new Error(
      "useTrackSettingsContainer must be used inside TrackSettingsContainersProvider.",
    );
  }
  return useCallback(
    (element: HTMLElement) => {
      register(kind, id, element);
      return () => register(kind, id, null);
    },
    [register, kind, id],
  );
}
