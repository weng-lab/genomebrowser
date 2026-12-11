export type RowGroup<Row> = {
  field: string;
  value: string;
  rows: Row[];
  /** The grouping fields left to group these rows by. */
  fields: readonly string[];
};

/**
 * `grouping` without fields that none of a collection's tracks have any more, as when a host
 * replaces a collection while the picker is open. The same array when no field is dropped, so a
 * grid given it doesn't regroup.
 */
export function withKnownFields<Grouping extends readonly string[]>(
  grouping: Grouping,
  fields: readonly string[],
): Grouping {
  const known = new Set(fields);
  if (grouping.every((field) => known.has(field))) {
    return grouping;
  }
  return grouping.filter((field) => known.has(field)) as readonly string[] as Grouping;
}

/**
 * Groups rows one level deep, as the grid's row grouping does. Each row is grouped by the first
 * of `fields` it has a value for, skipping fields it lacks; rows with none of them stay
 * ungrouped. The grid lists ungrouped rows before the groups, and groups in the order their
 * values first appear.
 */
export function groupRows<Row extends Record<string, unknown>>(
  rows: Row[],
  fields: readonly string[],
) {
  const ungrouped: Row[] = [];
  const groups = new Map<string, RowGroup<Row>>();

  for (const row of rows) {
    const index = fields.findIndex((field) => row[field] !== null && row[field] !== undefined);
    if (index === -1) {
      ungrouped.push(row);
      continue;
    }
    const field = fields[index];
    const value = formatCollectionValue(row[field], "");
    const key = JSON.stringify([field, value]);
    const group = groups.get(key);
    if (group) {
      group.rows.push(row);
    } else {
      groups.set(key, { field, value, rows: [row], fields: fields.slice(index + 1) });
    }
  }

  return { ungrouped, groups: [...groups.values()] };
}

export function formatCollectionValue(value: unknown, fallback: string): string {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    typeof value === "symbol"
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? fallback;
  } catch {
    return fallback;
  }
}
