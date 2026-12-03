"use client";

import Box from "@mui/material/Box";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useState } from "react";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";
import { useSession } from "../../sessions/SessionProvider";
import type { CollectionsState } from "../collectionsStore";
import type { Collection } from "../schema";
import { useCollections } from "../useCollections";
import type { CollectionsView } from "../views";
import { CollectionContent } from "./CollectionContent";
import { CollectionTree } from "./CollectionTree";

/**
 * Tracks and collections: the user's own tracks and collections and the Library's, in a tree,
 * with the chosen one's tracks beside it. Tracks are added to the active session, which can be
 * changed here, or to any other.
 */
export function CollectionsPage() {
  const [chosen, setView] = useState<CollectionsView>({ kind: "mine" });
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const view = shownView(chosen, status, collections);
  return (
    <WorkspacePage
      title="Tracks and collections"
      actions={<ActiveSessionPicker />}
      left={{ title: "Browse", children: <CollectionTree view={view} onSelect={setView} /> }}
    >
      <Box sx={{ minHeight: "100%" }}>
        {/* Each view starts with nothing selected or searched. */}
        <CollectionContent
          key={"id" in view ? `${view.kind}:${view.id}` : view.kind}
          view={view}
          onSelect={setView}
        />
      </Box>
    </WorkspacePage>
  );
}

/**
 * The view to show for the one chosen. Signed out, the user has only the Library. A collection
 * deleted elsewhere, or here, shows My tracks; Undo brings it back.
 */
function shownView(
  chosen: CollectionsView,
  status: CollectionsState["status"],
  collections: readonly Collection[],
): CollectionsView {
  if (status === "signed-out" && !chosen.kind.startsWith("library")) return { kind: "library" };
  const gone =
    chosen.kind === "collection" &&
    status === "ready" &&
    !collections.some(({ id }) => id === chosen.id);
  return gone ? { kind: "mine" } : chosen;
}

/** The session tracks are added to, which opens the chosen one. Hidden while there are none. */
function ActiveSessionPicker() {
  const sessions = useSession((session) => session.sessions);
  const activeId = useSession((session) => session.active?.id);
  const open = useSession((session) => session.open);
  if (sessions.length === 0) return null;
  return (
    <TextField
      select
      size="small"
      value={activeId ?? ""}
      onChange={(event) => void open(event.target.value)}
      // The header has no room for a floating label.
      slotProps={{
        htmlInput: { "aria-label": "Active session" },
        input: { startAdornment: <InputAdornment position="start">Session</InputAdornment> },
        select: { displayEmpty: true },
      }}
      sx={{ width: 280 }}
    >
      {activeId === undefined && (
        <MenuItem value="" disabled>
          None open
        </MenuItem>
      )}
      {sessions.map(({ id, name }) => (
        <MenuItem key={id} value={id}>
          {name}
        </MenuItem>
      ))}
    </TextField>
  );
}
