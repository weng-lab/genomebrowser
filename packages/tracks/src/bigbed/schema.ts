import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { sourceUrlSchema } from "../shared/schemas";
import { bedSchemaKeySchema } from "../shared/bedSchemas";
import { defaultRowHeight, rowHeightSchema } from "../shared/layout";

export const configSchema = z.object({
  bedSchema: fetchOnChange(bedSchemaKeySchema.optional()),
  url: fetchOnChange(sourceUrlSchema),
  rowHeight: rowHeightSchema.default(defaultRowHeight),
});

export type BigBedConfig = z.output<typeof configSchema>;
