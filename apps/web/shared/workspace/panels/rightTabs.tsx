"use client";

import { arrayMove } from "@dnd-kit/sortable";
import Apps from "@mui/icons-material/Apps";
import { createContext, useCallback, useContext, useReducer, useState } from "react";
import { flushSync } from "react-dom";
import { usePanelState } from "./panelState";
import { TabLauncher } from "./TabLauncher";
import type { WorkspaceTab } from "../types";

/**
 * The id of the launcher, the frame's own tab that lists the page's tabs to open one. It holds
 * the place of the next tab: whatever opens next takes its place, and when the last other tab
 * closes, it takes theirs, so an open panel is never empty.
 */
const LAUNCHER = "workspace:new-tab";

/** The right panel's open tab ids, in strip order, and the id of the one it shows. */
type TabState = { open: readonly string[]; active: string | undefined };
type TabAction =
  | { type: "open" | "select"; id: string }
  /** `listed` is the ids the page lists now, so the next tab is one the user can see. */
  | { type: "close"; id: string; listed: ReadonlySet<string> }
  /** Moves `id` to the place of `over`, as dropping it there does. */
  | { type: "move"; id: string; over: string; listed: ReadonlySet<string> }
  /** Closes every tab but `keep`, the main tab, which stays open if it was. */
  | { type: "rescope"; keep: string | undefined }
  /** Forgets tabs whose ids the page stopped offering, so they stay closed if offered again. */
  | { type: "forget"; ids: readonly string[] };

/**
 * The open tabs the page still lists, and the one that shows: the chosen one while it is
 * listed, otherwise the first. Ids the page stops listing, such as a removed track's, drop out,
 * and the launcher takes their place once none is left.
 */
function visibleTabs(state: TabState, listed: ReadonlySet<string>): TabState {
  const open = state.open.filter((id) => id === LAUNCHER || listed.has(id));
  if (open.length === 0 && state.open.length > 0) return { open: [LAUNCHER], active: LAUNCHER };
  const active = state.active !== undefined && open.includes(state.active) ? state.active : open[0];
  return { open, active };
}

function reduce(state: TabState, action: TabAction): TabState {
  switch (action.type) {
    case "open": {
      const { id } = action;
      // The launcher is always last, so a tab added at the end takes its place.
      const open = id === LAUNCHER ? state.open : state.open.filter((tab) => tab !== LAUNCHER);
      return { open: open.includes(id) ? open : [...open, id], active: id };
    }
    case "select":
      return state.open.includes(action.id) ? { ...state, active: action.id } : state;
    case "rescope": {
      const open = state.open.filter((tab) => tab === action.keep || tab === LAUNCHER);
      if (open.length === 0 && state.open.length > 0) return { open: [LAUNCHER], active: LAUNCHER };
      const active =
        state.active !== undefined && open.includes(state.active) ? state.active : open[0];
      return { open, active };
    }
    case "forget": {
      const forgotten = new Set(action.ids);
      const open = state.open.filter((id) => !forgotten.has(id));
      if (open.length === 0 && state.open.length > 0) return { open: [LAUNCHER], active: LAUNCHER };
      const active =
        state.active !== undefined && open.includes(state.active) ? state.active : open[0];
      return { open, active };
    }
    case "close": {
      const { id } = action;
      // Work from what the strip shows, and forget ids the page no longer lists.
      const { open, active } = visibleTabs(state, action.listed);
      const index = open.indexOf(id);
      if (index === -1) return state;
      const rest = open.filter((tab) => tab !== id);
      // Only closing the launcher itself empties the strip.
      if (rest.length === 0 && id !== LAUNCHER) return { open: [LAUNCHER], active: LAUNCHER };
      // Closing the shown tab shows its neighbor, the one after it when there is one.
      return {
        open: rest,
        active: active === id ? rest[Math.min(index, rest.length - 1)] : active,
      };
    }
    case "move": {
      const { id, over } = action;
      // The launcher stays last, where the next tab opens, so it neither moves nor is passed.
      if (id === over || id === LAUNCHER || over === LAUNCHER) return state;
      const { open, active } = visibleTabs(state, action.listed);
      const from = open.indexOf(id);
      const to = open.indexOf(over);
      if (from === -1 || to === -1) return state;
      // As the sortable strip places it while dragging.
      return { open: arrayMove([...open], from, to), active };
    }
  }
}

const OpenTabContext = createContext<((id: string) => void) | null>(null);
export const OpenTabProvider = OpenTabContext;

/**
 * Opens the page's right panel tab with `id`, in the launcher's place if it is open, or shows
 * it if it is already open, shows the right panel, and moves focus to the tab, as opening a
 * dialog would. Call it from the control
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

/**
 * The right panel's tabs for one page. Only the launcher starts open, so showing the panel
 * before opening a tab lists what it offers. The main tab, the first of `tabs`, opens like any
 * other, but its content is mounted from the start.
 */
export function useRightTabs(
  tabs: readonly WorkspaceTab[],
  { scope, returnFocus }: RightTabsOptions,
) {
  const main = tabs[0];
  const [state, dispatch] = useReducer(
    reduce,
    main !== undefined,
    (offered): TabState =>
      offered ? { open: [LAUNCHER], active: LAUNCHER } : { open: [], active: undefined },
  );
  // Tool tabs show what they belonged to when they opened, so a new scope closes them.
  const [tabScope, setTabScope] = useState(scope);
  // The tabs the strip showed last, to tell when one's id stops being offered.
  const [lastShown, setLastShown] = useState<readonly string[]>([]);
  if (scope !== tabScope) {
    setTabScope(scope);
    setLastShown([]);
    dispatch({ type: "rescope", keep: main?.id });
  }
  const rightOpen = usePanelState((panels) => panels.rightOpen);
  const setOpen = usePanelState((panels) => panels.setOpen);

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

  const listed = new Set(tabs.map(({ id }) => id));
  const visible = visibleTabs(state, listed);
  // A tab that showed and whose id the page stops offering, such as a removed track's settings,
  // is closed for good, not just hidden, so offering the id again does not bring it back. An id
  // that never showed, such as one saved before what it shows has loaded, stays open.
  if (visible.open.join("\n") !== lastShown.join("\n")) {
    const gone = lastShown.filter((id) => id !== LAUNCHER && !listed.has(id));
    setLastShown(visible.open);
    if (gone.length > 0) dispatch({ type: "forget", ids: gone });
  }
  const launcher: WorkspaceTab = {
    id: LAUNCHER,
    title: "New tab",
    icon: <Apps />,
    children: <TabLauncher tabs={tabs} onOpen={openTabAndFocus} />,
  };
  const shown = visible.open.flatMap(
    (id) => (id === LAUNCHER ? launcher : tabs.find((tab) => tab.id === id)) ?? [],
  );
  const active = shown.find(({ id }) => id === visible.active);
  const panelVisible = rightOpen && active !== undefined;

  const hide = () => {
    if (document.getElementById("right-panel")?.contains(document.activeElement)) returnFocus();
    setOpen("right", false);
  };
  const closeTab = (id: string) => {
    dispatch({ type: "close", id, listed });
    // Any other last tab leaves the launcher in its place.
    if (id === LAUNCHER && shown.length === 1) hide();
  };
  const selectTab = (id: string) => dispatch({ type: "select", id });
  /** Moves an open tab to the place of another, in any order but the launcher's, which stays last. */
  const moveTab = (id: string, over: string) => dispatch({ type: "move", id, over, listed });
  /** The open tabs the user can reorder, in strip order: every one but the launcher. */
  const movable = visible.open.filter((id) => id !== LAUNCHER);
  /** Opens the launcher, or shows it if it is already open. */
  const openLauncher = () => openTab(LAUNCHER);
  /** Hides a shown panel; otherwise shows it, opening the launcher when no tab is open. */
  const toggle = () => {
    if (panelVisible) hide();
    else if (active) setOpen("right", true);
    else openLauncher();
  };

  return {
    main,
    shown,
    active,
    visible: panelVisible,
    openTab,
    openTabAndFocus,
    openLauncher,
    closeTab,
    selectTab,
    moveTab,
    movable,
    hide,
    toggle,
  };
}
