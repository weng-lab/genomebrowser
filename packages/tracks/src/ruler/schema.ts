import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { hexColorSchema, httpUrlSchema } from "../shared/schemas";
export const configSchema = z.object({
  sequenceHighlightColor: hexColorSchema.default("#64748b"),
  distinguishMaskedBases: z.boolean().default(false),
  sequenceUrl: fetchOnChange(httpUrlSchema.optional()),
});
export type RulerConfig = z.output<typeof configSchema>;
