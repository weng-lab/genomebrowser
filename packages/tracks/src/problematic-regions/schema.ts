import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import type { bedSchemas } from "../shared/bedSchemas";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

const problematicRegionDatasets = ["encBlacklist", "grcExclusions"] as const;

export const problematicRegionsDefaults = {
  color: "#000000",
  display: "pack",
  rowHeight: 14,
  maxRows: 100,
} as const;

export const problematicRegionsConfigSchema = z.object({
  url: fetchOnChange(httpUrlSchema),
  dataset: fetchOnChange(z.enum(problematicRegionDatasets)),
  rowHeight: rowHeightSchema.default(problematicRegionsDefaults.rowHeight),
  maxRows: maxRowsSchema.default(problematicRegionsDefaults.maxRows),
});

export type ProblematicRegionsConfig = z.output<typeof problematicRegionsConfigSchema>;
export type ProblematicRegion = BigBedRecord<typeof bedSchemas.bed4>;
