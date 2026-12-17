"use client";

import { arrayMove } from "@dnd-kit/sortable";
import Apps from "@mui/icons-material/Apps";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { usePanelState } from "./panelState";
import { readSavedTabs, saveTabs, type SavedTabs } from "./savedPanels";
import { useTabId } from "./tabMemory";
import { TabLauncher } from "./TabLauncher";
import type { WorkspaceTab } from "../types";

/**
 * The id of the launcher, the frame's own tab that lists the page's tabs to open one. It holds
 * the place of the next tab: whatever opens next takes its place, and when the last other tab
 * closes, it takes theirs, so an open panel is never empty.
 */
const LAUNCHER = "workspace:new-tab";

/**
 * The right panel's open tab ids, in strip order, the id of the one it shows, and the open
 * ones that are previews. A tab opens as a preview, as a file does in an editor, so browsing
 * tools does not pile up tabs: while a preview shows, the next tab opens in its place. The user
 * keeps a preview by double-clicking it.
 */
type TabState = {
  open: readonly string[];
  active: string | undefined;
  previews: readonly string[];
};
type TabAction =
  /**
   * `keep` opens the tab kept rather than as a preview, as the main tab always opens.
   * `available` tells which preview the strip shows, the one the tab replaces.
   */
  | { type: "open"; id: string; keep: boolean; available: ReadonlySet<string> }
  /** `keep` turns a preview into a kept tab. */
  | { type: "select" | "keep"; id: string }
  /** `available` is the ids the page lists or builds now, so the next tab is one the user can see. */
  | { type: "close"; id: string; available: ReadonlySet<string> }
  /** Moves `id` to the place of `over`, as dropping it there does. */
  | { type: "move"; id: string; over: string; available: ReadonlySet<string> }
  /** Closes every tab but `keep`, the main tab, which stays open if it was. */
  | { type: "rescope"; keep: string | undefined }
  /** Forgets tabs whose ids the page stopped offering, so they stay closed if offered again. */
  | { type: "forget"; ids: readonly string[] }
  /** Replaces the tabs with ones saved for a scope. `main` is never a preview. */
  | { type: "restore"; saved: SavedTabs; main: string };

/**
 * The open tabs the page can still show, and the one that shows: the chosen one while it is
 * available, otherwise its neighbor. Ids the page stops listing or building, such as a removed
 * track's, drop out, and the launcher takes their place once none is left.
 */
function visibleTabs(state: TabState, available: ReadonlySet<string>): TabState {
  return keepOpen(state, (id) => id === LAUNCHER || available.has(id));
}

/**
 * Keeps the open tabs that pass `keep`. When the shown one goes, the tab after it shows, or
 * the one before it at the end, as closing it does, rather than the first.
 */
function keepOpen(state: TabState, keep: (id: string) => boolean): TabState {
  const open = state.open.filter(keep);
  if (open.length === 0 && state.open.length > 0) {
    return { open: [LAUNCHER], active: LAUNCHER, previews: [] };
  }
  if (state.active !== undefined && open.includes(state.active)) {
    return { ...state, open, active: state.active };
  }
  const index = state.active === undefined ? -1 : state.open.indexOf(state.active);
  const active =
    index === -1
      ? open[0]
      : (state.open.slice(index + 1).find(keep) ?? state.open.slice(0, index).findLast(keep));
  return { ...state, open, active };
}

/** Previews only ever name open tabs, so a closed tab's id opens again as a preview. */
function reduce(state: TabState, action: TabAction): TabState {
  const next = reduceTabs(state, action);
  if (next === state) return state;
  const open = new Set(next.open);
  const previews = next.previews.filter((id) => open.has(id));
  return previews.length === next.previews.length ? next : { ...next, previews };
}

function reduceTabs(state: TabState, action: TabAction): TabState {
  switch (action.type) {
    case "open": {
      const { id, keep } = action;
      if (id === LAUNCHER) {
        // The launcher is always last, and opening it never replaces a preview, so the tab
        // chosen in it opens at the end of the strip, in the launcher's place.
        const open = state.open.includes(id) ? state.open : [...state.open, id];
        return { ...state, open, active: id };
      }
      // The launcher holds the place of the next tab, so whatever opens closes it.
      const open = state.open.filter((tab) => tab !== LAUNCHER);
      if (open.includes(id)) {
        const previews = keep ? state.previews.filter((tab) => tab !== id) : state.previews;
        return { open, active: id, previews };
      }
      const previews = keep ? state.previews : [...state.previews, id];
      // A shown preview gives its place to the tab that opens next. The strip shows a neighbor
      // when the chosen tab is not available, such as a restored one whose track is gone.
      const shown = visibleTabs(state, action.available).active;
      const replaced = shown !== undefined && state.previews.includes(shown) ? shown : undefined;
      if (replaced !== undefined) {
        return { open: open.map((tab) => (tab === replaced ? id : tab)), active: id, previews };
      }
      // A tab added at the end takes the launcher's place.
      return { open: [...open, id], active: id, previews };
    }
    case "select":
      return state.open.includes(action.id) ? { ...state, active: action.id } : state;
    case "keep":
      return state.previews.includes(action.id)
        ? { ...state, previews: state.previews.filter((id) => id !== action.id) }
        : state;
    case "rescope": {
      const open = state.open.filter((tab) => tab === action.keep || tab === LAUNCHER);
      if (open.length === 0 && state.open.length > 0) {
        return { open: [LAUNCHER], active: LAUNCHER, previews: [] };
      }
      const active =
        state.active !== undefined && open.includes(state.active) ? state.active : open[0];
      return { open, active, previews: [] };
    }
    case "restore": {
      const { open, active, previews = [] } = action.saved;
      // The launcher stays last, and an open panel is never empty.
      const tabs = [
        ...open.filter((id) => id !== LAUNCHER),
        ...open.filter((id) => id === LAUNCHER),
      ];
      if (tabs.length === 0) return { open: [LAUNCHER], active: LAUNCHER, previews: [] };
      return {
        open: tabs,
        active: active !== undefined && tabs.includes(active) ? active : tabs[0],
        // Tabs saved before previews existed are kept tabs.
        previews: previews.filter((id) => id !== LAUNCHER && id !== action.main),
      };
    }
    case "forget": {
      const forgotten = new Set(action.ids);
      return keepOpen(state, (id) => !forgotten.has(id));
    }
    case "close": {
      const { id } = action;
      // Work from what the strip shows, and forget ids the page no longer lists.
      const { open, active } = visibleTabs(state, action.available);
      const index = open.indexOf(id);
      if (index === -1) return state;
      const rest = open.filter((tab) => tab !== id);
      // Only closing the launcher itself empties the strip.
      if (rest.length === 0 && id !== LAUNCHER) {
        return { open: [LAUNCHER], active: LAUNCHER, previews: [] };
      }
      // Closing the shown tab shows its neighbor, the one after it when there is one.
      return {
        ...state,
        open: rest,
        active: active === id ? rest[Math.min(index, rest.length - 1)] : active,
      };
    }
    case "move": {
      const { id, over } = action;
      // The launcher stays last, where the next tab opens, so it neither moves nor is passed.
      if (id === over || id === LAUNCHER || over === LAUNCHER) return state;
      const { open, active } = visibleTabs(state, action.available);
      const from = open.indexOf(id);
      const to = open.indexOf(over);
      if (from === -1 || to === -1) return state;
      // As the sortable strip places it while dragging.
      return { ...state, open: arrayMove([...open], from, to), active };
    }
  }
}

export type OpenTabOptions = {
  /**
   * `false` leaves focus where it is, for a control the user may use again at once, such as a
   * feature in the browser whose details the tab shows; the page then says what opened.
   */
  focus?: boolean;
};
type OpenTab = (id: string, options?: OpenTabOptions) => void;

const OpenTabContext = createContext<OpenTab | null>(null);
export const OpenTabProvider = OpenTabContext;

const ShownTabContext = createContext<string | undefined>(undefined);
export const ShownTabProvider = ShownTabContext;

/** The id of the tab the right panel shows, or nothing while the panel is hidden. */
export function useShownTab(): string | undefined {
  return useContext(ShownTabContext);
}

/**
 * Opens the page's right panel tab with `id` as a preview, in the shown preview's place if one
 * shows, otherwise in the launcher's place if it is open, or shows it if it is already open,
 * shows the right panel, and moves focus to the tab, as opening a dialog would, unless `focus`
 * is `false`. Call it from the control the user chose. The page lists the tabs it can show in
 * `WorkspacePage`'s `right`.
 */
export function useOpenTab(): OpenTab {
  const openTab = useContext(OpenTabContext);
  if (!openTab) throw new Error("useOpenTab must be called inside a WorkspacePage");
  return openTab;
}

const KeepTabContext = createContext<((id: string) => void) | null>(null);
export const KeepTabProvider = KeepTabContext;

/**
 * Keeps the right panel tab calling it open if it is a preview, so the next tab opens at the end
 * of the strip rather than in its place. Call it when the user starts work in the tab that only the tab
 * holds, such as a draft it has not applied, so opening another tab cannot discard it.
 */
export function useKeepTab(): () => void {
  const id = useTabId();
  const keepTab = useContext(KeepTabContext);
  if (id === null || !keepTab)
    throw new Error("useKeepTab must be called inside a right panel tab");
  return useCallback(() => keepTab(id), [keepTab, id]);
}

type RightTabsOptions = {
  /**
   * What the tabs belong to, such as the open session. This browser saves each scope's tabs,
   * which tab shows, and whether the panel shows, and restores them when the scope returns,
   * after a reload too. A scope with nothing saved keeps only the main tab open. Saved tabs are
   * read while rendering, so pass a scope only once the page has hydrated.
   */
  scope: string | undefined;
  /**
   * Called when the panel hides while focus is inside it, before it hides, since a hidden panel
   * is inert and would otherwise drop focus to the page body.
   */
  returnFocus: () => void;
  /**
   * Builds a tab the page does not list from its open id, such as one track's settings, or
   * returns nothing once what it shows is gone. The launcher offers only listed tabs.
   */
  build?: (id: string) => WorkspaceTab | undefined;
};

/**
 * The right panel's tabs for one page. Only the launcher starts open, so showing the panel
 * before opening a tab lists what it offers, until a scope with saved tabs restores them. The
 * main tab, the first of `tabs`, opens like any other, but its content is mounted from the start.
 */
export function useRightTabs(
  tabs: readonly WorkspaceTab[],
  { scope, returnFocus, build }: RightTabsOptions,
) {
  const main = tabs[0];
  const [state, dispatch] = useReducer(
    reduce,
    main !== undefined,
    (offered): TabState =>
      offered
        ? { open: [LAUNCHER], active: LAUNCHER, previews: [] }
        : { open: [], active: undefined, previews: [] },
  );
  // Tool tabs show what they belonged to when they opened, so a new scope closes them and
  // restores the tabs it had. Nothing is restored until a scope arrives, and `WorkspacePage`
  // passes one only after hydrating, so the first render matches the server's, which has no
  // saved tabs.
  const [tabScope, setTabScope] = useState<{ scope: string | undefined; visible?: boolean }>({
    scope: undefined,
  });
  // The tabs the strip showed last, to tell when one's id stops being offered.
  const [lastShown, setLastShown] = useState<readonly string[]>([]);
  // Counts tabs dropping out or giving way to another while focus is in the panel, so focus can
  // follow when it went with one.
  const [dropped, setDropped] = useState(0);
  if (scope !== tabScope.scope) {
    const saved = scope === undefined ? undefined : readSavedTabs(scope);
    setTabScope({ scope, visible: saved?.visible });
    setLastShown([]);
    if (saved && main !== undefined) dispatch({ type: "restore", saved, main: main.id });
    else dispatch({ type: "rescope", keep: main?.id });
  }
  const rightOpen = usePanelState((panels) => panels.rightOpen);
  const setOpen = usePanelState((panels) => panels.setOpen);
  // The panel's visibility is the workspace's, shared across pages, so it is restored after
  // rendering, though before painting.
  const restoreVisible = useEffectEvent((visible: boolean) => {
    if (!visible && document.getElementById("right-panel")?.contains(document.activeElement))
      returnFocus();
    setOpen("right", visible);
  });
  useLayoutEffect(() => {
    if (tabScope.visible !== undefined) restoreVisible(tabScope.visible);
  }, [tabScope]);
  useEffect(() => {
    if (scope === undefined || main === undefined) return;
    saveTabs(scope, {
      open: [...state.open],
      active: state.active,
      previews: [...state.previews],
      visible: rightOpen,
    });
  }, [scope, main, state, rightOpen]);

  const mainId = main?.id;
  // The ids available at the last commit, so a tab opened from a stable callback replaces the
  // preview the strip shows.
  const availableRef = useRef<ReadonlySet<string>>(new Set());
  /**
   * Opens a tab without moving focus, as the panel's own toggles do. Every tab but the main one
   * opens as a preview, in the shown preview's place. Focus in the pane that gives way, such as
   * a field the user typed in before clicking a button that does not take focus, as in Safari
   * and Firefox on macOS, falls to the page body, so it moves to the new tab instead.
   */
  const openTab = useCallback(
    (id: string) => {
      if (document.getElementById("right-panel")?.contains(document.activeElement)) {
        setDropped((count) => count + 1);
      }
      dispatch({ type: "open", id, keep: id === mainId, available: availableRef.current });
      setOpen("right", true);
    },
    [setOpen, mainId],
  );
  /** Opens a tab for a control elsewhere on the page and moves focus to it, unless told not to. */
  const openTabAndFocus = useCallback(
    (id: string, options?: OpenTabOptions) => {
      if (options?.focus === false) {
        openTab(id);
        return;
      }
      // Commit first, so the tab exists and the panel is no longer inert.
      flushSync(() => openTab(id));
      document
        .querySelector<HTMLElement>('#right-panel [role="tab"][aria-selected="true"]')
        ?.focus();
    },
    [openTab],
  );

  const listed = new Set(tabs.map(({ id }) => id));
  const built = new Map(
    state.open.flatMap((id) => {
      if (id === LAUNCHER || listed.has(id)) return [];
      const tab = build?.(id);
      return tab ? [[id, tab] as const] : [];
    }),
  );
  const available = new Set([...listed, ...built.keys()]);
  useLayoutEffect(() => {
    availableRef.current = available;
  });
  const visible = visibleTabs(state, available);
  // A tab that showed and whose id the page stops offering, such as a removed track's settings,
  // is closed for good, not just hidden, so offering the id again does not bring it back, after
  // a reload too. An id that never showed, such as a saved one whose track has not loaded yet,
  // stays open. A tab the user closed or replaced is no longer open, so it neither needs
  // forgetting nor takes focus with it.
  if (visible.open.join("\n") !== lastShown.join("\n")) {
    const open = new Set(state.open);
    const gone = lastShown.filter((id) => id !== LAUNCHER && !available.has(id) && open.has(id));
    setLastShown(visible.open);
    if (gone.length > 0) {
      dispatch({ type: "forget", ids: gone });
      setDropped((count) => count + 1);
    }
  }
  // A tab that drops out or gives way takes its pane with it, such as a settings tab whose own
  // Remove track button removed its track, or a preview another tab replaced. Focus in it falls
  // to the page body then, so it moves to the tab that shows next instead.
  useLayoutEffect(() => {
    if (dropped === 0) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    document
      .querySelector<HTMLElement>('#right-panel:not([inert]) [role="tab"][aria-selected="true"]')
      ?.focus();
  }, [dropped]);
  const launcher: WorkspaceTab = {
    id: LAUNCHER,
    title: "New tab",
    icon: <Apps />,
    children: <TabLauncher tabs={tabs} onOpen={openTabAndFocus} />,
  };
  const shown = visible.open.flatMap(
    (id) =>
      (id === LAUNCHER ? launcher : (tabs.find((tab) => tab.id === id) ?? built.get(id))) ?? [],
  );
  const active = shown.find(({ id }) => id === visible.active);
  const panelVisible = rightOpen && active !== undefined;

  const hide = () => {
    if (document.getElementById("right-panel")?.contains(document.activeElement)) returnFocus();
    setOpen("right", false);
  };
  const closeTab = (id: string) => {
    dispatch({ type: "close", id, available });
    // Any other last tab leaves the launcher in its place.
    if (id === LAUNCHER && shown.length === 1) hide();
  };
  const selectTab = (id: string) => dispatch({ type: "select", id });
  /** Keeps a preview tab open, so the next tab opens at the end of the strip, not in its place. */
  const keepTab = useCallback((id: string) => dispatch({ type: "keep", id }), []);
  /** Moves an open tab to the place of another, in any order but the launcher's, which stays last. */
  const moveTab = (id: string, over: string) => dispatch({ type: "move", id, over, available });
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
    /** The id of the tab the panel shows, or nothing while it is hidden, for `useShownTab`. */
    shownId: panelVisible ? active.id : undefined,
    openTab,
    openTabAndFocus,
    openLauncher,
    closeTab,
    selectTab,
    keepTab,
    /** The open tabs that are previews. */
    previews: new Set(state.previews),
    moveTab,
    movable,
    hide,
    toggle,
  };
}
