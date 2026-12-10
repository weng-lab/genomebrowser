/** Returns ordered field names from the BED AutoSQL types supported by our typed readers. */
export function getAutoSqlFieldNames(autoSql: string) {
  const declarations = autoSql.replace(/"(?:\\.|[^"\\])*"/g, "");
  return [
    ...declarations.matchAll(
      /\b(?:uint|int|string|lstring|char|bigint|double|enum\s*\([^)]*\))(?:\s*\[\s*\w+\s*\])?\s+(\w+)\s*;/g,
    ),
  ].map((match) => match[1]);
}
