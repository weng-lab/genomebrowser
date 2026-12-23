import { createContext, use, useEffect, useMemo, useRef, useState } from "react";

/** The form's track, and where its host keeps what the form leaves unfinished when it closes. */
export const TrackSettingsScopeContext = createContext<{
  trackId: string;
  pending: Map<string, unknown>;
  onFailure?: (message: string) => void;
} | null>(null);

/** What a setting has unfinished, such as a check of a new file, if anything. */
export type PendingSetting<Value> = {
  get: () => Value | undefined;
  /** Replaces it, or ends it with undefined. */
  set: (value: Value | undefined) => void;
  /** Tells the host why it failed, if the component is gone and so can't show it. */
  fail: (message: string) => void;
};

/**
 * What the setting `name` of the form's track has unfinished, which outlives the form: opened
 * again, the form gets it back, to go on with or to stop. A form can go without being closed, as
 * when a table scrolls its row away. Without a `TrackSettingsScope`, it's the component's own.
 */
export function usePendingSetting<Value>(name: string): PendingSetting<Value> {
  const scope = use(TrackSettingsScopeContext);
  const [own] = useState(() => new Map<string, unknown>());
  const pending = scope?.pending ?? own;
  const onFailure = scope?.onFailure;
  const key = JSON.stringify([scope?.trackId, name]);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useMemo(
    () => ({
      get: () => pending.get(key) as Value | undefined,
      set(value) {
        if (value === undefined) pending.delete(key);
        else pending.set(key, value);
      },
      fail(message) {
        if (!mounted.current) onFailure?.(message);
      },
    }),
    [pending, key, onFailure],
  );
}
