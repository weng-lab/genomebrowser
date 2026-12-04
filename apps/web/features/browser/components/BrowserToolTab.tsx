"use client";

import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import { useSession } from "../../sessions/SessionProvider";
import type { SessionStores } from "../regions/regionGroups";

/**
 * The content of a browser tool's right panel tab: `children`, given the open session's
 * stores, padded and scrolling within the panel. Tool tabs open from the browser and close
 * when the open session changes, so a session is open whenever one shows.
 */
export function BrowserToolTab({ children }: { children: (stores: SessionStores) => ReactNode }) {
  const stores = useSession((session) => session.active?.stores);
  if (!stores) return null;
  return <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>{children(stores)}</Box>;
}
