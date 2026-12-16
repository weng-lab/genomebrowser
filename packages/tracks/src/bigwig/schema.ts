import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { clampIndicatorSchema, sourceUrlSchema } from "../shared/schemas";

const yRangeSchema = z
  .object({ min: z.number().optional(), max: z.number().optional() })
  .refine((range) => range.min === undefined || range.max === undefined || range.min < range.max, {
    error: "min must be less than max",
    path: ["min"],
  });
export const configSchema = z.object({
  url: fetchOnChange(sourceUrlSchema),
  fillWithZero: z.boolean().default(false),
  yRange: yRangeSchema.optional(),
  ...clampIndicatorSchema.shape,
});

export type BigWigConfig = z.output<typeof configSchema>;
export type YRangeOverride = NonNullable<BigWigConfig["yRange"]>;
