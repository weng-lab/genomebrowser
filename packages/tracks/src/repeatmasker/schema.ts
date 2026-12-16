import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { sourceUrlSchema } from "../shared/schemas";
import { rowHeightSchema } from "../shared/layout";

export const configSchema = z.object({
  sources: fetchOnChange(z.object({ standard: sourceUrlSchema, joined: sourceUrlSchema })),
  view: fetchOnChange(z.enum(["standard", "joined"]).default("standard")),
  rowHeight: rowHeightSchema.default(24),
  showLabels: z.boolean().default(true),
  showStrandArrows: z.boolean().default(true),
  highlightClassOnHover: z.boolean().default(true),
  showUnalignedExtents: z.boolean().default(true),
  maxDetailBases: fetchOnChange(z.number().int().positive().default(1_000_000)),
});
export type RepeatMaskerConfig = z.output<typeof configSchema>;
