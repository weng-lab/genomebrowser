import type { BigBedMetadata } from "@weng-lab/genomic-reader";
import type { z } from "zod";

/** Reader schemas describe the columns that follow the three genomic coordinates. */
export function bigBedFieldNames(schema: z.ZodObject) {
  return ["chrom", "chromStart", "chromEnd", ...Object.keys(schema.shape)];
}

/** Returns ordered field names from the BED AutoSQL types supported by our typed readers. */
export function getAutoSqlFieldNames(autoSql: string) {
  // An unterminated field description must not swallow declarations on the next line.
  const declarations = autoSql.replaceAll(/"(?:\\[^\r\n]|[^"\\\r\n])*(?:"|(?=[\r\n]|$))/g, "");
  return [
    ...declarations.matchAll(
      /\b(?:uint|int|string|lstring|char|bigint|double|enum\s*\([^)]*\))(?:\s*\[\s*\w+\s*\])?\s+(\w+)\s*;/g,
    ),
  ].map((match) => match[1]);
}

export function bigBedLayoutMismatch(
  metadata: BigBedMetadata,
  definedFieldCount: number,
  expectedNames: readonly string[],
  allowMissingAutoSql = false,
) {
  if (
    metadata.definedFieldCount !== definedFieldCount ||
    metadata.fieldCount !== expectedNames.length
  ) {
    return "field-count";
  }
  if (metadata.autoSql === undefined) {
    return allowMissingAutoSql ? undefined : "autosql";
  }

  const names = getAutoSqlFieldNames(metadata.autoSql);
  if (
    names.length !== expectedNames.length ||
    names.some((name, index) => name !== expectedNames[index])
  ) {
    return "autosql";
  }
}
