"use client";

import { createContext, useCallback, useContext, useReducer, useState } from "react";
import { flushSync } from "react-dom";
import { usePanelState } from "./panelState";
import type { WorkspaceTab } from "../types";

/** The right panel's open tab ids, in strip order, and the id of the one it shows. */
type TabState = { open: readonly string[]; active: string | undefined };
type TabAction =
  | { type: "open" | "select"; id: string }
  /** `listed` is the ids the page lists now, so the next tab is one the user can see. */
  | { type: "close"; id: string; listed: ReadonlySet<string> }
  /** Closes every tab but `keep`, the main tab, which stays open if it was. */
  | { type: "rescope"; keep: string | undefined };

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
  switch (action.type) {
    case "open": {
      const { id } = action;
      return { open: state.open.includes(id) ? state.open : [...state.open, id], active: id };
    }
    case "select":
      return state.open.includes(action.id) ? { ...state, active: action.id } : state;
    case "rescope": {
      const open = state.open.filter((tab) => tab === action.keep);
      return { open, active: open[0] };
    }
    case "close": {
      const { id } = action;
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
 * Opens the page's right panel tab with `id`, or shows it if it is already open, shows the
 * right panel, and moves focus to the tab, as opening a dialog would. Call it from the control
 * the user chose. The page lists the tabs it can show in `WorkspacePage`'s `right`.
 */
export function useOpenTab(): (id: string) => void {
  const openTab = useContext(OpenTabContext);
  if (!openTab) throw new Error("useOpenTab must be called inside a WorkspacePage");
  return openTab;
}

type RightTabsOptions = {
  /** What the tabs belong to, such as the open session. When it changes, all but the main tab close. */
  scope: string | undefined;
  /**
   * Called when the panel hides while focus is inside it, before it hides, since a hidden panel
   * is inert and would otherwise drop focus to the page body.
   */
  returnFocus: () => void;
};

/** The right panel's tabs for one page. The page starts with its main tab, the first of `tabs`, open. */
export function useRightTabs(
  tabs: readonly WorkspaceTab[],
  { scope, returnFocus }: RightTabsOptions,
) {
  const main = tabs[0];
  const [state, dispatch] = useReducer(reduce, main?.id, (id) => ({
    open: id === undefined ? [] : [id],
    active: id,
  }));
  // Tool tabs show what they belonged to when they opened, so a new scope closes them.
  const [tabScope, setTabScope] = useState(scope);
  if (scope !== tabScope) {
    setTabScope(scope);
    dispatch({ type: "rescope", keep: main?.id });
  }
  const rightOpen = usePanelState((panels) => panels.rightOpen);
  const setOpen = usePanelState((panels) => panels.setOpen);

  const listed = new Set(tabs.map(({ id }) => id));
  const visible = visibleTabs(state, listed);
  const shown = visible.open.flatMap((id) => tabs.find((tab) => tab.id === id) ?? []);
  const active = shown.find(({ id }) => id === visible.active);
  const panelVisible = rightOpen && active !== undefined;

  /** Opens a tab without moving focus, as the panel's own toggles do. */
  const openTab = useCallback(
    (id: string) => {
      dispatch({ type: "open", id });
      setOpen("right", true);
    },
    [setOpen],
  );
  /** Opens a tab for a control elsewhere on the page and moves focus to it. */
  const openTabAndFocus = useCallback(
    (id: string) => {
      // Commit first, so the tab exists and the panel is no longer inert.
      flushSync(() => openTab(id));
      document
        .querySelector<HTMLElement>('#right-panel [role="tab"][aria-selected="true"]')
        ?.focus();
    },
    [openTab],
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

  return {
    main,
    shown,
    active,
    visible: panelVisible,
    openTab,
    openTabAndFocus,
    closeTab,
    selectTab,
    hide,
    toggle,
  };
}
