/**
 * A list of rows in one column that can shrink below the rows' text, so long names and
 * coordinates truncate. `CollapsibleSection`s go in one.
 */
export const rowListSx = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: 0.5,
} as const;
