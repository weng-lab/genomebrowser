import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";

export type ContextMenuPosition = {
  /** Horizontal viewport coordinate in CSS pixels (MouseEvent.clientX). */
  x: number;
  /** Vertical viewport coordinate in CSS pixels (MouseEvent.clientY). */
  y: number;
};

export type ContextMenuStore = {
  open: boolean;
  trackId?: string;
  position: ContextMenuPosition;
  openContextMenu: (trackId: string, position: ContextMenuPosition) => void;
  closeContextMenu: () => void;
};

export type ContextMenuStoreInstance = UseBoundStore<StoreApi<ContextMenuStore>>;

export function createContextMenuStore(): ContextMenuStoreInstance {
  return create<ContextMenuStore>((set) => ({
    open: false,
    trackId: undefined,
    position: { x: 0, y: 0 },
    openContextMenu: (trackId, position) => set({ open: true, trackId, position }),
    closeContextMenu: () => set({ open: false }),
  }));
}
