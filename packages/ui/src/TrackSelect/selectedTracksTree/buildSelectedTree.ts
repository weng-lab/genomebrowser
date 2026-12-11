import { getOrderedSelectedRows } from "../collection/collectionOrder";
import { groupRows } from "../collection/collectionGrouping";
import type { TrackSelectCollectionRecord } from "../collection/collectionCompilation";

export type SelectedTreeNode = {
  id: string;
  label: string;
  kind: "root" | "group" | "leaf";
  trackIds: string[];
  children?: SelectedTreeNode[];
};

export function buildSelectedTree({
  collection,
  grouping,
  selectedIds,
}: {
  collection: TrackSelectCollectionRecord;
  grouping: readonly string[];
  selectedIds: Set<string>;
}): SelectedTreeNode | undefined {
  const rows = getOrderedSelectedRows(collection, grouping, selectedIds);
  if (rows.length === 0) {
    return undefined;
  }

  const children = buildGroupNodes({
    rows,
    fields: grouping,
    collectionId: collection.id,
    path: [],
  });

  return {
    id: `${collection.id}::root`,
    label: collection.label,
    kind: "root",
    trackIds: rows.map((row) => row.id),
    children,
  };
}

type SelectedTreeRow = ReturnType<typeof getOrderedSelectedRows>[number];

function buildGroupNodes({
  rows,
  fields,
  collectionId,
  path,
}: {
  rows: SelectedTreeRow[];
  fields: readonly string[];
  collectionId: string;
  path: string[];
}): SelectedTreeNode[] {
  if (fields.length === 0) {
    return rows.map((row) => leafNode(collectionId, row));
  }

  const { ungrouped, groups } = groupRows(rows, fields);

  return [
    ...ungrouped.map((row) => leafNode(collectionId, row)),
    ...groups.map((group) => {
      const nextPath = [
        ...path,
        `${encodeURIComponent(group.field)}=${encodeURIComponent(group.value)}`,
      ];

      return {
        id: `${collectionId}::group::${nextPath.join("::")}`,
        label: group.value,
        kind: "group" as const,
        trackIds: group.rows.map((row) => row.id),
        children: buildGroupNodes({
          rows: group.rows,
          fields: group.fields,
          collectionId,
          path: nextPath,
        }),
      };
    }),
  ];
}

function leafNode(collectionId: string, row: SelectedTreeRow): SelectedTreeNode {
  return {
    id: `${collectionId}::leaf::${row.id}`,
    label: row.title,
    kind: "leaf",
    trackIds: [row.id],
  };
}
