import { useEffect, useRef, type RefObject } from "react";

/**
 * Puts focus on the row that takes over from one that leaves its place, which would drop focus
 * with it: a row that moves into or out of a section mounts again elsewhere, and a removed row
 * or section unmounts. `focusNext` names, before the change, the rows whose actions buttons may
 * take focus, in order; `actionsRef` records each row's button. When none is shown, such as in a
 * collapsed section, `list` takes focus, or `fallback` once the list is gone. Regions and Manage
 * tracks use it.
 */
export function useRowFocus(
  list: RefObject<HTMLElement | null>,
  fallback: RefObject<HTMLElement | null>,
) {
  const pending = useRef<readonly string[] | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // An effect, so it runs after a closing menu or dialog, unmounting, restores focus to what
  // opened it.
  useEffect(() => {
    const ids = pending.current;
    if (ids === null) return;
    pending.current = null;
    const row = ids.map((id) => buttons.current.get(id)).find((button) => button);
    (row ?? list.current ?? fallback.current)?.focus();
  });
  return {
    focusNext: (ids: readonly string[]) => {
      pending.current = ids;
    },
    actionsRef: (id: string) => (button: HTMLButtonElement | null) => {
      if (button) buttons.current.set(id, button);
      else buttons.current.delete(id);
    },
  };
}

/**
 * The rows that take focus when those in `leaving` go from `order`: the ones after them, then
 * the ones before, nearest first.
 */
export function neighbors(order: readonly string[], leaving: readonly string[]) {
  const gone = new Set(leaving);
  const last = order.findLastIndex((id) => gone.has(id));
  if (last === -1) return [];
  const staying = (ids: readonly string[]) => ids.filter((id) => !gone.has(id));
  return [...staying(order.slice(last + 1)), ...staying(order.slice(0, last)).reverse()];
}
