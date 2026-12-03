"use client";

import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import CropFree from "@mui/icons-material/CropFree";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import LocalLibraryOutlined from "@mui/icons-material/LocalLibraryOutlined";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { libraryCollections, libraryTracks } from "../library";
import { useCollections } from "../useCollections";
import { ungroupedTrackIds, type CollectionsView } from "../views";

type CollectionTreeProps = {
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
};

/**
 * Every place the page can show: the user's tracks, their collections and their tracks in no
 * collection, then the Library and its collections, each with how many tracks it has.
 */
export function CollectionTree({ view, onSelect }: CollectionTreeProps) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const tracks = useCollections((state) => state.tracks);
  const collections = useCollections((state) => state.collections);
  const library = libraryCollections(assembly);
  const isView = (other: CollectionsView) =>
    other.kind === view.kind && ("id" in other ? "id" in view && other.id === view.id : true);
  const item = (
    target: CollectionsView,
    label: string,
    count: number,
    icon: ReactNode,
    nested = true,
  ) => (
    <ListItemButton
      key={"id" in target ? `${target.kind}:${target.id}` : target.kind}
      selected={isView(target)}
      onClick={() => onSelect(target)}
      sx={{ borderRadius: 1, pl: nested ? 3 : 1, py: nested ? 0.5 : 0.75 }}
    >
      <ListItemIcon sx={{ minWidth: 28, color: "primary.dark" }}>{icon}</ListItemIcon>
      <ListItemText
        primary={label}
        slotProps={{
          primary: {
            noWrap: true,
            variant: nested ? "body2" : "subtitle1",
            sx: nested ? undefined : { fontWeight: "fontWeightMedium" },
          },
        }}
      />
      <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
        {count}
      </Typography>
    </ListItemButton>
  );

  const signedIn = status !== "signed-out";
  return (
    <List component="nav" aria-label="Tracks and collections" dense sx={{ px: 1 }}>
      {signedIn && (
        <>
          {item(
            { kind: "mine" },
            "My tracks",
            tracks.length,
            <CollectionsBookmarkOutlined fontSize="small" />,
            false,
          )}
          {collections.map(({ id, name, trackIds }) =>
            item(
              { kind: "collection", id },
              name,
              trackIds.length,
              trackIds.length > 0 ? (
                <Layers fontSize="small" />
              ) : (
                <LayersOutlined fontSize="small" />
              ),
            ),
          )}
          {item(
            { kind: "ungrouped" },
            "Ungrouped",
            ungroupedTrackIds(tracks, collections).length,
            <CropFree fontSize="small" />,
          )}
          <Divider sx={{ my: 1 }} />
        </>
      )}
      {item(
        { kind: "library" },
        "Library",
        libraryTracks(assembly).length,
        <LocalLibraryOutlined fontSize="small" />,
        false,
      )}
      {library.map(({ id, name, trackIds }) =>
        item({ kind: "libraryCollection", id }, name, trackIds.length, <Layers fontSize="small" />),
      )}
    </List>
  );
}
