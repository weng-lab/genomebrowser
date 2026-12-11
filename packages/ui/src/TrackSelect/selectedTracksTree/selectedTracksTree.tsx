import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { SimpleTreeView } from "@mui/x-tree-view/SimpleTreeView";
import { useMemo } from "react";
import type { TrackSelectCollectionRecord } from "../collection/collectionCompilation";
import { withKnownFields } from "../collection/collectionGrouping";
import type { SelectedByCollection } from "../collection/collectionSelection";
import { trackSelectPanelHeight } from "../trackSelectConstants";
import { buildSelectedTree } from "./buildSelectedTree";
import { SelectedTreeItem } from "./selectedTreeItem";

type SelectedTracksTreeProps = {
  collections: TrackSelectCollectionRecord[];
  selectedByCollection: SelectedByCollection;
  groupingByCollection: ReadonlyMap<string, string[]>;
  selectedCount: number;
  onRemoveTrackIds: (trackIds: string[]) => void;
};

export function SelectedTracksTree({
  collections,
  selectedByCollection,
  groupingByCollection,
  selectedCount,
  onRemoveTrackIds,
}: SelectedTracksTreeProps) {
  const trees = useMemo(
    () =>
      collections.flatMap((collection) => {
        const selectedIds = selectedByCollection.get(collection.id) ?? new Set<string>();
        const grouping = withKnownFields(
          groupingByCollection.get(collection.id) ?? collection.grouping,
          collection.fields,
        );
        const tree = buildSelectedTree({ collection, grouping, selectedIds });
        return tree ? [tree] : [];
      }),
    [collections, groupingByCollection, selectedByCollection],
  );
  return (
    <Paper
      sx={{
        height: trackSelectPanelHeight,
        width: "100%",
        border: "10px solid",
        borderColor: "grey.200",
        boxSizing: "border-box",
        borderRadius: 2,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          py: 1,
          backgroundColor: "grey.200",
          flexShrink: 0,
        }}
      >
        <Avatar
          sx={{
            width: 30,
            height: 30,
            fontSize: 14,
            fontWeight: "bold",
            bgcolor: "white",
            color: "text.primary",
          }}
        >
          {selectedCount}
        </Avatar>
        <Typography fontWeight="bold">Active Tracks</Typography>
      </Box>
      <Box sx={{ flex: 1, overflow: "auto", p: 1 }}>
        {trees.length > 0 ? (
          <SimpleTreeView itemChildrenIndentation={12}>
            {trees.map((tree) => (
              <SelectedTreeItem key={tree.id} node={tree} onRemove={onRemoveTrackIds} />
            ))}
          </SimpleTreeView>
        ) : (
          <Typography color="text.secondary" variant="body2" sx={{ p: 2 }}>
            No selected tracks.
          </Typography>
        )}
      </Box>
    </Paper>
  );
}
