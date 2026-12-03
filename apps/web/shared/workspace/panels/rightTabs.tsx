"use client";

import { createContext, useCallback, useContext, useReducer } from "react";
import { usePanelState } from "./panelState";
import type { WorkspaceTab } from "../types";

/** The right panel's open tab ids, in strip order, and the id of the one it shows. */
type TabState = { open: readonly string[]; active: string | undefined };
type TabAction =
  | { type: "open" | "select"; id: string }
  /** `listed` is the ids the page lists now, so the next tab is one the user can see. */
  | { type: "close"; id: string; listed: ReadonlySet<string> };

/**
 * The open tabs the page still lists, and the one that shows: the chosen one while it is
 * listed, otherwise the first. Ids the page stops listing, such as a removed track's, drop out.
 */
function visibleTabs(state: TabState, listed: ReadonlySet<string>): TabState {
  const open = state.open.filter((id) => listed.has(id));
  const active = state.active !== undefined && open.includes(state.active) ? state.active : open[0];
  return { open, active };
}

function reduce(state: TabState, action: TabAction): TabState {
  const { id } = action;
  switch (action.type) {
    case "open":
      return { open: state.open.includes(id) ? state.open : [...state.open, id], active: id };
    case "select":
      return state.open.includes(id) ? { ...state, active: id } : state;
    case "close": {
      // Work from what the strip shows, and forget ids the page no longer lists.
      const { open, active } = visibleTabs(state, action.listed);
      const index = open.indexOf(id);
      if (index === -1) return state;
      const rest = open.filter((tab) => tab !== id);
      // Closing the shown tab shows its neighbor, the one after it when there is one.
      return {
        open: rest,
        active: active === id ? rest[Math.min(index, rest.length - 1)] : active,
      };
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
 * open. Hiding the panel while focus is inside it calls `returnFocus` first, since a hidden
 * panel is inert and would otherwise drop focus to the page body.
 */
export function useRightTabs(tabs: readonly WorkspaceTab[], returnFocus: () => void) {
  const main = tabs[0];
  const [state, dispatch] = useReducer(reduce, main?.id, (id) => ({
    open: id === undefined ? [] : [id],
    active: id,
  }));
  const rightOpen = usePanelState((panels) => panels.rightOpen);
  const setOpen = usePanelState((panels) => panels.setOpen);

  const listed = new Set(tabs.map(({ id }) => id));
  const visible = visibleTabs(state, listed);
  const shown = visible.open.flatMap((id) => tabs.find((tab) => tab.id === id) ?? []);
  const active = shown.find(({ id }) => id === visible.active);
  const panelVisible = rightOpen && active !== undefined;

  const openTab = useCallback(
    (id: string) => {
      dispatch({ type: "open", id });
      setOpen("right", true);
    },
    [setOpen],
  );
  const hide = () => {
    if (document.getElementById("right-panel")?.contains(document.activeElement)) returnFocus();
    setOpen("right", false);
  };
  const closeTab = (id: string) => {
    dispatch({ type: "close", id, listed });
    if (shown.length === 1 && shown[0].id === id) hide();
  };
  const selectTab = (id: string) => dispatch({ type: "select", id });
  /** Hides a shown panel; otherwise shows it, opening the main tab when no tab is open. */
  const toggle = () => {
    if (panelVisible) hide();
    else if (active) setOpen("right", true);
    else if (main) openTab(main.id);
  };

  return { main, shown, active, visible: panelVisible, openTab, closeTab, selectTab, hide, toggle };
}
