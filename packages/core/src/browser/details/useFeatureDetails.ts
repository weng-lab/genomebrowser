import type { ReactNode } from "react";
import { useTrackRuntime } from "../../modules/trackRuntimeState";
import { useFeatureDetailsStore } from "../state/browserContextState";
import type { FeatureDetailsTarget } from "./types";

/**
 * Where a track renderer shows the details of a feature the user selects: the host's
 * container while `GenomeBrowser`'s `featureDetails` is given, or `null`, so the track shows
 * them in its own window.
 */
export function useFeatureDetails(): FeatureDetailsTarget | null {
  const runtime = useTrackRuntime();
  const hosted = useFeatureDetailsStore((state) => state.openInHost !== undefined);
  const show = useFeatureDetailsStore((state) => state.show);
  if (!hosted) return null;
  return {
    show: (content: ReactNode) => show(runtime.getContext().base.id, content),
  };
}
