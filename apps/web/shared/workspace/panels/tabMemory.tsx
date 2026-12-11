"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type Memory = { scope: string | undefined; values: ReadonlyMap<string, unknown> };
type MemoryContextValue = {
  values: ReadonlyMap<string, unknown>;
  remember: (id: string, value: unknown) => void;
};

const MemoryContext = createContext<MemoryContextValue | null>(null);
const TabIdContext = createContext<string | null>(null);

/** Names the right panel tab that the content inside belongs to, for `useTabMemory`. */
export function TabIdProvider({ value, children }: { value: string; children: ReactNode }) {
  return <TabIdContext value={value}>{children}</TabIdContext>;
}

/**
 * Keeps what the right panel's tabs remember for `scope`, the page's `rightScope`, and forgets
 * it when that changes, as the tabs it belonged to close then. Its own state, apart from the
 * page's, so a tab remembering a value renders only the tabs that read theirs.
 */
export function TabMemoryProvider({
  scope,
  children,
}: {
  scope: string | undefined;
  children: ReactNode;
}) {
  const [memory, setMemory] = useState<Memory>(() => ({ scope, values: new Map() }));
  if (memory.scope !== scope) setMemory({ scope, values: new Map() });
  const remember = useCallback(
    (id: string, value: unknown) =>
      setMemory((current) => ({ ...current, values: new Map(current.values).set(id, value) })),
    [],
  );
  const value = useMemo(() => ({ values: memory.values, remember }), [memory.values, remember]);
  return <MemoryContext value={value}>{children}</MemoryContext>;
}

/**
 * A value the right panel tab calling it keeps after it closes, so it can reopen as the user
 * left it, as a dialog's choices would: `initial` until the tab sets one, and again once the
 * page's `rightScope` changes. Each tab keeps one value, so keep several fields in one object.
 */
export function useTabMemory<T>(initial: T): readonly [T, (value: T) => void] {
  const id = useContext(TabIdContext);
  const memory = useContext(MemoryContext);
  if (id === null || !memory)
    throw new Error("useTabMemory must be called inside a right panel tab");
  const { values, remember } = memory;
  // The tab with `id` is the only one that sets it, always with a `T`.
  const value = values.has(id) ? (values.get(id) as T) : initial;
  const setValue = useCallback((next: T) => remember(id, next), [remember, id]);
  return [value, setValue] as const;
}
