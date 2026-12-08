/** One column that can shrink below the rows' text, so long names and coordinates truncate. */
export const listSx = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: 0.5,
} as const;
