import { createContext, use } from "react";
import type { RegisterContentGroup } from "../viewport/useContentTransform";
import type { BrowserPan } from "../viewport/useBrowserPan";

/**
 * What every track in the stack shares: the browser's frame geometry and its pan
 * wiring. Changes only with the geometry, which every
 * track redraws for anyway; the visible region stays a prop so this value does
 * not change on every pan.
 */
export type TrackStackContextValue = {
  marginWidth: number;
  gutterWidth: number;
  trackWidth: number;
  titleSize: number;
  registerContentGroup: RegisterContentGroup;
  panDrag: BrowserPan;
};

export const TrackStackContext = createContext<TrackStackContextValue | null>(null);

export function useTrackStack() {
  const context = use(TrackStackContext);
  if (!context) {
    throw new Error("useTrackStack must be used within a TrackStack");
  }
  return context;
}
