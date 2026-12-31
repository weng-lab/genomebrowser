"use client";

import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import LocalLibraryOutlined from "@mui/icons-material/LocalLibraryOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { useSimpleTreeViewApiRef } from "@mui/x-tree-view/hooks";
import { SimpleTreeView } from "@mui/x-tree-view/SimpleTreeView";
import { TreeItem, treeItemClasses } from "@mui/x-tree-view/TreeItem";
import { useEffect, useId, useState, type ReactNode } from "react";
import { SelectField } from "../../../shared/ui/SelectField";
import { assemblyOptions } from "../../browser/assemblyDefinitions";
import { useCollections } from "../CollectionsProvider";
import { libraryGroups } from "../library";
import type { CollectionsView } from "../views";
import { CollectionIcon } from "./CollectionIcon";

type CollectionTreeProps = {
  onAssembly: (assembly: string) => void;
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
};

type Item = {
  view: CollectionsView;
  name: string;
  /** A collection's track count; groups have none. */
  count?: number;
  icon: ReactNode;
  children?: Item[];
};

const itemId = (view: CollectionsView) => ("id" in view ? `${view.kind}:${view.id}` : view.kind);

/**
 * Every place the page can show: the user's collections and Recently deleted, then the Library's
 * groups and their collections. Each collection shows how many tracks it has; sections and groups
 * show no count, as a total of tracks there would read as a count of collections.
 */
export function CollectionTree({ view, onSelect, onAssembly }: CollectionTreeProps) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const mine: Item[] = [
    ...collections.map(
      ({ id, name, tracks, builtIn }): Item => ({
        view: { kind: "collection", id },
        name,
        count: tracks.length,
        icon: <CollectionIcon builtIn={builtIn} count={tracks.length} />,
      }),
    ),
    {
      view: { kind: "trash" },
      name: "Recently deleted",
      icon: <DeleteOutlined fontSize="small" sx={{ color: "text.secondary" }} />,
    },
  ];
  const curated: Item[] = libraryGroups(assembly).map((group) => ({
    view: { kind: "libraryGroup", id: group.id },
    name: group.name,
    icon: <FolderOutlined fontSize="small" sx={{ color: "primary.dark" }} />,
    children: group.collections.map(({ id, name, trackCount }) => ({
      view: { kind: "libraryCollection", id },
      name,
      count: trackCount,
      icon: <CollectionIcon builtIn={null} count={trackCount} />,
    })),
  }));
  return (
    // The panel leaves scrolling to its content; an open group can be taller than the page.
    <Box
      component="nav"
      aria-label="Tracks and collections"
      sx={{ px: 1, py: 1, flexGrow: 1, minHeight: 0, overflowY: "auto" }}
    >
      <Box sx={{ px: 0.5, pt: 0.5, pb: 1 }}>
        <SelectField
          label="Assembly"
          options={assemblyOptions}
          value={assembly}
          onChange={onAssembly}
        />
      </Box>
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
 * of them. Groups start closed, as the Library has dozens of collections; their arrows close and
 * open them, and their names show them. Whatever the page shows, however it was chosen, opens
 * the group it's in and scrolls into view.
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
  const apiRef = useSimpleTreeViewApiRef();
  // Its own ID from the first render, so items can be found to scroll to when the page opens.
  const treeId = useId();
  /** The group to open so `id` shows: its own group, or itself when it is a group. */
  const groupFor = (id: string) =>
    items.find(
      (item) =>
        item.children &&
        (itemId(item.view) === id || item.children.some((child) => itemId(child.view) === id)),
    );
  // The groups as the user last left them open, and what the page showed then. Whatever the
  // page shows since, however it was chosen, opens its group too, until the user opens or closes
  // one; closing it keeps it closed.
  const [opened, setOpened] = useState<{ groups: readonly string[]; at?: string }>({
    groups: [],
  });
  const group = groupFor(selected);
  const revealed = opened.at === selected || !group ? undefined : itemId(group.view);
  const expanded =
    revealed && !opened.groups.includes(revealed) ? [...opened.groups, revealed] : opened.groups;
  const shown = all.some((item) => itemId(item.view) === selected);
  useEffect(() => {
    const tree = apiRef.current;
    if (shown) tree?.getItemDOMElement(selected)?.scrollIntoView({ block: "nearest" });
  }, [apiRef, selected, shown]);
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
        selectedItems={shown ? selected : null}
        onSelectedItemsChange={(event, id) => {
          // A group's arrow only opens and closes it; its click reaches the item too.
          const target = event?.target;
          if (target instanceof Element && target.closest(`.${treeItemClasses.iconContainer}`))
            return;
          const item = all.find((each) => itemId(each.view) === id);
          if (item) onSelect(item.view);
        }}
        apiRef={apiRef}
        id={treeId}
        expandedItems={expanded}
        onExpandedItemsChange={(_, ids) => setOpened({ groups: ids, at: selected })}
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
