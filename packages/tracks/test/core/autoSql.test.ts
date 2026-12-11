import { expect, it } from "vitest";
import { bigBedLayoutMismatch, getAutoSqlFieldNames } from "../../src/shared/autoSql";

it("recovers ordered field names after an unterminated field description", () => {
  const autoSql = [
    "table intervals",
    '"An example schema"',
    "(",
    String.raw`  string chrom; "Description with escaped \"quotes\" and uint ignored;"`,
    '  uint chromStart; "Missing quote with string ignored;',
    '  uint chromEnd; "End position"',
    '  lstring[count] values; "Values"',
    ")",
  ].join("\n");
  const metadata = { autoSql, fieldCount: 4, definedFieldCount: 3, zoomLevels: [] };
  const names = ["chrom", "chromStart", "chromEnd", "values"];

  expect(getAutoSqlFieldNames(autoSql)).toEqual(names);
  expect(bigBedLayoutMismatch(metadata, 3, names)).toBeUndefined();
  expect(bigBedLayoutMismatch(metadata, 3, [...names.slice(0, 3), "unknown"])).toBe("autosql");
  expect(bigBedLayoutMismatch(metadata, 4, names)).toBe("field-count");
  const missing = { ...metadata, autoSql: undefined };
  expect(bigBedLayoutMismatch(missing, 3, names)).toBe("autosql");
  expect(bigBedLayoutMismatch(missing, 3, names, true)).toBeUndefined();
});
