"use client";

import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import LocalLibraryOutlined from "@mui/icons-material/LocalLibraryOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { SimpleTreeView } from "@mui/x-tree-view/SimpleTreeView";
import { TreeItem } from "@mui/x-tree-view/TreeItem";
import type { ReactNode } from "react";
import { useCollections } from "../CollectionsProvider";
import { libraryGroups } from "../library";
import type { CollectionsView } from "../views";
import { CollectionIcon } from "./CollectionGrids";

type CollectionTreeProps = {
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
};

type Item = {
  view: CollectionsView & { id: string };
  name: string;
  /** A collection's track count; groups have none. */
  count?: number;
  icon: ReactNode;
  children?: Item[];
};

const itemId = (view: CollectionsView) => ("id" in view ? `${view.kind}:${view.id}` : view.kind);

/**
 * Every place the page can show: the user's collections, then the Library's groups and their
 * collections. Each collection shows how many tracks it has; sections and groups show no count,
 * as a total of tracks there would read as a count of collections.
 */
export function CollectionTree({ view, onSelect }: CollectionTreeProps) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const mine: Item[] = collections.map(({ id, name, tracks, isDefault }) => ({
    view: { kind: "collection", id },
    name,
    count: tracks.length,
    icon: <CollectionIcon isDefault={isDefault} count={tracks.length} />,
  }));
  const curated: Item[] = libraryGroups(assembly).map((group) => ({
    view: { kind: "libraryGroup", id: group.id },
    name: group.name,
    icon: <FolderOutlined fontSize="small" sx={{ color: "primary.dark" }} />,
    children: group.collections.map(({ id, name, trackCount }) => ({
      view: { kind: "libraryCollection", id },
      name,
      count: trackCount,
      icon: <CollectionIcon isDefault={false} count={trackCount} />,
    })),
  }));
  return (
    <Box component="nav" aria-label="Tracks and collections" sx={{ px: 1, py: 1 }}>
      {status !== "signed-out" && (
        <>
          <TreeSection
            header={{ kind: "mine" }}
            title="My collections"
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
        icon={<LocalLibraryOutlined fontSize="small" />}
        items={curated}
        view={view}
        onSelect={onSelect}
      />
    </Box>
  );
}

/**
 * A section's header, which shows the whole section, then its collections as a tree, or groups
 * of them. Groups start open; their arrows close and open them, and their names show them.
 */
function TreeSection({
  header,
  title,
  icon,
  items,
  view,
  onSelect,
}: {
  header: CollectionsView;
  title: string;
  icon: ReactNode;
  items: Item[];
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
}) {
  const selected = itemId(view);
  const all = items.flatMap((item) => [item, ...(item.children ?? [])]);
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
      </ButtonBase>
      <SimpleTreeView
        aria-label={title}
        selectedItems={all.some((item) => itemId(item.view) === selected) ? selected : null}
        onSelectedItemsChange={(_, id) => {
          const item = all.find((each) => itemId(each.view) === id);
          if (item) {
            onSelect(item.view);
          }
        }}
        defaultExpandedItems={items
          .filter(({ children }) => children)
          .map(({ view }) => itemId(view))}
        expansionTrigger="iconContainer"
      >
        {items.map((item) => (
          <TreeNode key={itemId(item.view)} item={item} />
        ))}
      </SimpleTreeView>
    </>
  );
}

function TreeNode({ item }: { item: Item }) {
  return (
    <TreeItem
      itemId={itemId(item.view)}
      label={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          {item.icon}
          <Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>
            {item.name}
          </Typography>
          {item.count !== undefined && <Count value={item.count} />}
        </Box>
      }
      sx={{ "& .MuiTreeItem-content": { py: 0.75, borderRadius: 1, pl: 3 } }}
    >
      {item.children?.map((child) => (
        <TreeNode key={itemId(child.view)} item={child} />
      ))}
    </TreeItem>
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
