import { useMemo, type ReactNode } from "react";
import { TrackSettingsScopeContext } from "./pendingSettings";

/**
 * Keeps what a track's settings form leaves unfinished in `pending`, for `usePendingSetting`. The
 * browser does this for its own forms; a host that renders one elsewhere keeps a map for as long
 * as it shows the tracks, and gives it to each form.
 */
export function TrackSettingsScope({
  trackId,
  pending,
  onFailure,
  children,
}: {
  trackId: string;
  pending: Map<string, unknown>;
  /** Told why something failed once its form was gone, as nothing else says so. */
  onFailure?: (message: string) => void;
  children: ReactNode;
}) {
  const scope = useMemo(() => ({ trackId, pending, onFailure }), [trackId, pending, onFailure]);
  return <TrackSettingsScopeContext value={scope}>{children}</TrackSettingsScopeContext>;
}
