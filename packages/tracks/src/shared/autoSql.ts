/** Returns ordered field names from the BED AutoSQL types supported by our typed readers. */
export function getAutoSqlFieldNames(autoSql: string) {
  const declarations = autoSql.replaceAll(/"(?:\\.|[^"\\])*"/g, "");
  return [
    ...declarations.matchAll(
      /\b(?:uint|int|string|lstring|char)(?:\s*\[\s*\w+\s*\])?\s+(\w+)\s*;/g,
    ),
  ].map((match) => match[1]);
}
