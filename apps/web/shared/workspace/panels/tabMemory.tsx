"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { z } from "zod";
import { readSavedTabs, saveTabs } from "./savedPanels";

type Memory = {
  scope: string | undefined;
  values: ReadonlyMap<string, unknown>;
  /** Whether a tab remembered something since the scope's memory was read, so it needs saving. */
  changed: boolean;
};
type MemoryContextValue = {
  values: ReadonlyMap<string, unknown>;
  remember: (id: string, value: unknown) => void;
};

const MemoryContext = createContext<MemoryContextValue | null>(null);
const TabIdContext = createContext<string | null>(null);

/**
 * Names the right panel tab that the content inside belongs to, for `useTabMemory` and
 * `useKeepTab`.
 */
export function TabIdProvider({ value, children }: { value: string; children: ReactNode }) {
  return <TabIdContext value={value}>{children}</TabIdContext>;
}

/** The id of the right panel tab the caller renders in, or nothing outside one. */
export function useTabId(): string | null {
  return useContext(TabIdContext);
}

/** What the tabs remembered for `scope` in this browser, or nothing for no scope. */
function savedMemory(scope: string | undefined): Memory {
  const saved = scope === undefined ? undefined : readSavedTabs(scope)?.memory;
  return { scope, values: new Map(Object.entries(saved ?? {})), changed: false };
}

/**
 * Keeps what the right panel's tabs remember for `scope`, the page's `rightScope`, and swaps
 * it for what they remembered for the new scope when that changes, as the tabs swap too. This
 * browser saves it with the scope's tabs. Its own state, apart from the page's, so a tab
 * remembering a value renders only the tabs that read theirs.
 */
export function TabMemoryProvider({
  scope,
  children,
}: {
  scope: string | undefined;
  children: ReactNode;
}) {
  // As with the tabs, nothing is read from storage until a scope arrives.
  const [memory, setMemory] = useState<Memory>(() => savedMemory(undefined));
  if (memory.scope !== scope) setMemory(savedMemory(scope));
  const remember = useCallback(
    (id: string, value: unknown) =>
      setMemory((current) => ({
        ...current,
        values: new Map(current.values).set(id, value),
        changed: true,
      })),
    [],
  );
  useEffect(() => {
    if (memory.scope === undefined || !memory.changed) return;
    saveTabs(memory.scope, { memory: Object.fromEntries(memory.values) });
  }, [memory]);
  const value = useMemo(() => ({ values: memory.values, remember }), [memory.values, remember]);
  return <MemoryContext value={value}>{children}</MemoryContext>;
}

/**
 * A value the right panel tab calling it keeps after it closes, so it can reopen as the user
 * left it, as a dialog's choices would: `initial` until the tab sets one. The page's
 * `rightScope` keeps one per scope, and this browser saves it, so it survives a reload. Each
 * tab keeps one value, so keep several fields in one object. It must be JSON, and `schema`
 * checks it when it is read back, since an older version of the app may have saved it; a value
 * that fails reads as `initial`.
 */
export function useTabMemory<T>(
  initial: T,
  schema: z.ZodType<T>,
): readonly [T, (value: T) => void] {
  const id = useTabId();
  const memory = useContext(MemoryContext);
  if (id === null || !memory)
    throw new Error("useTabMemory must be called inside a right panel tab");
  const { values, remember } = memory;
  const stored = values.get(id);
  // Parsing copies the value, so parse once per stored value to keep it the same between renders.
  const saved = useMemo(
    () => (stored === undefined ? undefined : schema.safeParse(stored)),
    [stored, schema],
  );
  const value = saved?.success ? saved.data : initial;
  const setValue = useCallback((next: T) => remember(id, next), [remember, id]);
  return [value, setValue] as const;
}
