"use client";

import { createContext, useContext } from "react";
import { useStore } from "zustand";
import type { CollectionsState, CollectionsStore } from "./collectionsStore";

export const CollectionsContext = createContext<CollectionsStore | null>(null);

/** Select collections state or operations. Select single values so unrelated changes do not render. */
export function useCollections<T>(selector: (state: CollectionsState) => T): T {
  const store = useContext(CollectionsContext);
  if (!store) throw new Error("useCollections must be used within CollectionsProvider");
  return useStore(store, selector);
}
