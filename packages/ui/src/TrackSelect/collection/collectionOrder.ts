import type { CollectionGridRow, TrackSelectCollectionRecord } from "./collectionCompilation";
import { groupRows } from "./collectionGrouping";

/** Orders a collection's selected rows as the grid shows them under `grouping`. */
export function getOrderedSelectedRows(
  collection: TrackSelectCollectionRecord,
  grouping: readonly string[],
  selectedIds: Set<string>,
) {
  const selectedRows = collection.rows.filter((row) => selectedIds.has(row.id));
  return flattenGroups(selectedRows, grouping);
}

function flattenGroups(rows: CollectionGridRow[], fields: readonly string[]): CollectionGridRow[] {
  if (fields.length === 0) {
    return rows;
  }

  const { ungrouped, groups } = groupRows(rows, fields);
  return [...ungrouped, ...groups.flatMap((group) => flattenGroups(group.rows, group.fields))];
}
