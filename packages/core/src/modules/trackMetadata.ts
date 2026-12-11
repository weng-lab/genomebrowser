/**
 * Names collection grids and sorting use for a track's own ID, title, and type. A metadata
 * field with one of these names would be hidden behind the track's own value, so editors
 * refuse them.
 */
export const builtInTrackFields: readonly string[] = ["id", "title", "type"];

const builtInFields: ReadonlySet<string> = new Set(builtInTrackFields);

export function isBuiltInTrackField(field: string) {
  return builtInFields.has(field);
}

/**
 * Lists the metadata fields the tracks use, in the order they first appear, without the
 * built-in field names. Collection grids make one column for each.
 */
export function trackMetadataFields(
  tracks: readonly { metadata?: Readonly<Record<string, unknown>> }[],
): string[] {
  const fields = new Set<string>();
  for (const track of tracks) {
    for (const field of Object.keys(track.metadata ?? {})) {
      if (!builtInFields.has(field)) {
        fields.add(field);
      }
    }
  }
  return [...fields];
}
