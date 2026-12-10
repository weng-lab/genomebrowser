"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Side } from "../types";
import { readSavedWidth, saveWidth } from "./savedPanels";

/** Each side panel's width limits, in pixels, and the width it starts at and resets to. */
export const sidePanelSizes = {
  left: { defaultWidth: 300, minWidth: 180, maxWidth: 480 },
  right: { defaultWidth: 360, minWidth: 280, maxWidth: 720 },
} satisfies Record<Side, { defaultWidth: number; minWidth: number; maxWidth: number }>;

type PanelState = {
  leftOpen: boolean;
  /** The id of the left panel a navigation entry chose. `useShownLeftPanel` reads which shows. */
  leftPanel: string | undefined;
  /** Starts hidden, so a page's tools stay out of the way until the user asks for one. */
  rightOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  toggle: (side: Side) => void;
  setOpen: (side: Side, open: boolean) => void;
  setWidth: (side: Side, width: number) => void;
  /** Shows the left panel with `id`, opening the left side if it is collapsed. */
  showLeft: (id: string) => void;
};
function createPanelState() {
  return createStore<PanelState>((set) => ({
    leftOpen: true,
    leftPanel: undefined,
    rightOpen: false,
    leftWidth: sidePanelSizes.left.defaultWidth,
    rightWidth: sidePanelSizes.right.defaultWidth,
    toggle: (side) =>
      set((state) =>
        side === "left" ? { leftOpen: !state.leftOpen } : { rightOpen: !state.rightOpen },
      ),
    setOpen: (side, open) => set(side === "left" ? { leftOpen: open } : { rightOpen: open }),
    setWidth: (side, width) => set(side === "left" ? { leftWidth: width } : { rightWidth: width }),
    showLeft: (id) => set({ leftPanel: id, leftOpen: true }),
  }));
}
const PanelStateContext = createContext<ReturnType<typeof createPanelState> | null>(null);
/** How long the right panel's width must stay put before this browser saves it. */
const SAVE_WIDTH_DELAY_MS = 300;

/**
 * The panels' state for the workspace's lifetime. This browser saves the right panel's width,
 * restored after the first render, which matches the server's. A drag changes the width every
 * frame, so it is saved once the width settles, or at once when the page hides or the
 * workspace unmounts.
 */
export function PanelStateProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createPanelState);
  useLayoutEffect(() => {
    const saved = readSavedWidth();
    const { minWidth, maxWidth } = sidePanelSizes.right;
    if (saved !== undefined)
      store.getState().setWidth("right", Math.min(maxWidth, Math.max(minWidth, saved)));
    let pending: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (pending === undefined) return;
      clearTimeout(pending);
      pending = undefined;
      saveWidth(store.getState().rightWidth);
    };
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.rightWidth === previous.rightWidth) return;
      clearTimeout(pending);
      pending = setTimeout(flush, SAVE_WIDTH_DELAY_MS);
    });
    window.addEventListener("pagehide", flush);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [store]);
  return <PanelStateContext value={store}>{children}</PanelStateContext>;
}
export function usePanelState<T>(selector: (state: PanelState) => T): T {
  const store = useContext(PanelStateContext);
  if (!store) throw new Error("WorkspacePage must be rendered inside Workspace");
  return useStore(store, selector);
}
