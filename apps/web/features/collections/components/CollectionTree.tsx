"use client";

import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import LocalLibraryOutlined from "@mui/icons-material/LocalLibraryOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { SimpleTreeView } from "@mui/x-tree-view/SimpleTreeView";
import { TreeItem } from "@mui/x-tree-view/TreeItem";
import type { ReactNode } from "react";
import { useCollections } from "../CollectionsProvider";
import { libraryCollections, libraryTracks } from "../library";
import type { CollectionsView } from "../views";
import { CollectionIcon } from "./CollectionGrids";

type CollectionTreeProps = {
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
};

type Item = {
  view: CollectionsView & { id: string };
  name: string;
  count: number;
  icon: ReactNode;
};

const itemId = (view: CollectionsView) => ("id" in view ? `${view.kind}:${view.id}` : view.kind);

/**
 * Every place the page can show: the user's collections, then the Library and its collections,
 * each with how many tracks it has.
 */
export function CollectionTree({ view, onSelect }: CollectionTreeProps) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const library = libraryCollections(assembly);
  const mine: Item[] = collections.map(({ id, name, tracks, isDefault }) => ({
    view: { kind: "collection", id },
    name,
    count: tracks.length,
    icon: <CollectionIcon isDefault={isDefault} count={tracks.length} />,
  }));
  const curated: Item[] = library.map(({ id, name, trackIds }) => ({
    view: { kind: "libraryCollection", id },
    name,
    count: trackIds.length,
    icon: <CollectionIcon isDefault={false} count={trackIds.length} />,
  }));
  return (
    <Box component="nav" aria-label="Tracks and collections" sx={{ px: 1, py: 1 }}>
      {status !== "signed-out" && (
        <>
          <TreeSection
            header={{ kind: "mine" }}
            title="My collections"
            count={collections.reduce((sum, { tracks }) => sum + tracks.length, 0)}
            icon={<CollectionsBookmarkOutlined fontSize="small" />}
            items={mine}
            view={view}
            onSelect={onSelect}
          />
          <Divider sx={{ my: 1 }} />
        </>
      )}
      <TreeSection
        header={{ kind: "library" }}
        title="Library"
        count={libraryTracks(assembly).length}
        icon={<LocalLibraryOutlined fontSize="small" />}
        items={curated}
        view={view}
        onSelect={onSelect}
      />
    </Box>
  );
}

/** A section's header, which shows the whole section, then its collections as a tree. */
function TreeSection({
  header,
  title,
  count,
  icon,
  items,
  view,
  onSelect,
}: {
  header: CollectionsView;
  title: string;
  count: number;
  icon: ReactNode;
  items: Item[];
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
}) {
  const selected = itemId(view);
  return (
    <>
      <ButtonBase
        onClick={() => onSelect(header)}
        aria-current={selected === itemId(header) ? "page" : undefined}
        sx={{
          width: "100%",
          justifyContent: "flex-start",
          gap: 1.5,
          px: 1,
          py: 1,
          borderRadius: 1,
          color: "primary.dark",
          "&:hover, &.Mui-focusVisible": { bgcolor: "action.hover" },
          "&[aria-current]": { bgcolor: "action.selected" },
        }}
      >
        {icon}
        <Typography
          variant="subtitle1"
          sx={{ fontWeight: "fontWeightMedium", flexGrow: 1, textAlign: "left" }}
        >
          {title}
        </Typography>
        <Count value={count} />
      </ButtonBase>
      <SimpleTreeView
        aria-label={title}
        selectedItems={items.some((item) => itemId(item.view) === selected) ? selected : null}
        onSelectedItemsChange={(_, id) => {
          const item = items.find((each) => itemId(each.view) === id);
          if (item) onSelect(item.view);
        }}
      >
        {items.map((item) => (
          <TreeItem
            key={itemId(item.view)}
            itemId={itemId(item.view)}
            label={
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                {item.icon}
                <Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>
                  {item.name}
                </Typography>
                <Count value={item.count} />
              </Box>
            }
            sx={{ "& .MuiTreeItem-content": { py: 0.75, borderRadius: 1, pl: 3 } }}
          />
        ))}
      </SimpleTreeView>
    </>
  );
}

function Count({ value }: { value: number }) {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ fontVariantNumeric: "tabular-nums", ml: 1 }}
    >
      {value}
    </Typography>
  );
}
