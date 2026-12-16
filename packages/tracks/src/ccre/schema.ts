import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { sourceUrlSchema } from "../shared/schemas";
import { defaultRowHeight, rowHeightSchema } from "../shared/layout";

export const configSchema = z.object({
  url: fetchOnChange(sourceUrlSchema),
  rowHeight: rowHeightSchema.default(defaultRowHeight),
});

export type CcreBigBedConfig = z.output<typeof configSchema>;
