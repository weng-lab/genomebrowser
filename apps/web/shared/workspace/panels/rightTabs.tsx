"use client";

import { createContext, useCallback, useContext, useReducer } from "react";
import { usePanelState } from "./panelState";
import type { WorkspaceTab } from "../types";

/** The right panel's open tabs, in strip order, and the id of the one it shows. */
type TabState = { open: readonly string[]; active: string | undefined };
type TabAction = { type: "open" | "close" | "select"; id: string };

function reduce(state: TabState, { type, id }: TabAction): TabState {
  switch (type) {
    case "open":
      return { open: state.open.includes(id) ? state.open : [...state.open, id], active: id };
    case "select":
      return state.open.includes(id) ? { ...state, active: id } : state;
    case "close": {
      const index = state.open.indexOf(id);
      if (index === -1) return state;
      const open = state.open.filter((tab) => tab !== id);
      // Closing the shown tab shows its neighbor, the one after it when there is one.
      const active = state.active === id ? open[Math.min(index, open.length - 1)] : state.active;
      return { open, active };
    }
  }
}

const OpenTabContext = createContext<((id: string) => void) | null>(null);
export const OpenTabProvider = OpenTabContext;

/**
 * Opens the page's right panel tab with `id`, or shows it if it is already open, and shows
 * the right panel. The page lists the tabs it can show in `WorkspacePage`'s `right`.
 */
export function useOpenTab(): (id: string) => void {
  const openTab = useContext(OpenTabContext);
  if (!openTab) throw new Error("useOpenTab must be called inside a WorkspacePage");
  return openTab;
}

/**
 * The right panel's tabs for one page. The page starts with its main tab, the first of `tabs`,
 * open. Open ids the page no longer lists, such as a removed track's, are left out of `shown`.
 */
export function useRightTabs(tabs: readonly WorkspaceTab[]) {
  const main = tabs[0];
  const [state, dispatch] = useReducer(reduce, main?.id, (id) => ({
    open: id === undefined ? [] : [id],
    active: id,
  }));
  const rightOpen = usePanelState((panels) => panels.rightOpen);
  const setOpen = usePanelState((panels) => panels.setOpen);

  const shown = state.open.flatMap((id) => tabs.find((tab) => tab.id === id) ?? []);
  const active = shown.find(({ id }) => id === state.active) ?? shown[0];
  const visible = rightOpen && active !== undefined;

  const openTab = useCallback(
    (id: string) => {
      dispatch({ type: "open", id });
      setOpen("right", true);
    },
    [setOpen],
  );
  const closeTab = (id: string) => {
    dispatch({ type: "close", id });
    if (shown.length === 1 && shown[0].id === id) setOpen("right", false);
  };
  const selectTab = (id: string) => dispatch({ type: "select", id });
  /** Hides a shown panel; otherwise shows it, opening the main tab when no tab is open. */
  const toggle = () => {
    if (visible) setOpen("right", false);
    else if (active) setOpen("right", true);
    else if (main) openTab(main.id);
  };

  return { main, shown, active, visible, openTab, closeTab, selectTab, toggle };
}
