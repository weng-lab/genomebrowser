import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import {
  clampIndicatorSchema,
  hexColorSchema,
  httpUrlSchema,
  sourceUrlSchema,
} from "../shared/schemas";

export const windowLabels = {
  mean: "Mean",
  max: "Maximum",
  min: "Minimum",
  extrema: "Min–max",
} as const;
export const windows = ["mean", "max", "min", "extrema"] as const;
export const graphTypes = ["bar", "points"] as const;

const yRangeSchema = z
  .object({ min: z.number().optional(), max: z.number().optional() })
  .refine((range) => range.min === undefined || range.max === undefined || range.min < range.max, {
    error: "min must be less than max",
    path: ["min"],
  });

const sourceLabelSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: z.string().min(1).optional(),
  color: hexColorSchema,
  defaultSelected: z.boolean().default(true),
});
const sourceSchema = sourceLabelSchema.extend({ url: httpUrlSchema });

const signalSchema = z
  .object({
    assembly: z.string().min(1),
    primary: sourceLabelSchema,
    overlays: z.array(sourceSchema).default([]),
    selectedSources: z.array(z.string()).optional(),
    defaultHeight: z.number().min(20).default(50),
  })
  .refine(
    ({ primary, overlays }) =>
      new Set([primary.id, ...overlays.map(({ id }) => id)]).size === overlays.length + 1,
    "Signal sources must have unique IDs.",
  );

export const configSchema = z.object({
  url: fetchOnChange(sourceUrlSchema),
  fillWithZero: z.boolean().default(false),
  defaultRange: yRangeSchema.optional(),
  yRange: yRangeSchema.optional(),
  negativeColor: hexColorSchema.optional(),
  ...clampIndicatorSchema.shape,
  signal: fetchOnChange(signalSchema.optional()),
  graphType: z.enum(graphTypes).optional(),
  windowing: z.enum(windows).optional(),
  smoothing: z.number().int().min(0).max(16).optional(),
  referenceLine: z.number().optional(),
});

export type BigWigConfig = z.output<typeof configSchema>;
export type YRangeOverride = NonNullable<BigWigConfig["yRange"]>;
export type BigWigSignalOptions = z.output<typeof signalSchema>;
export type SignalSource = z.output<typeof sourceSchema>;

export function signalSources(url: string, { primary, overlays }: BigWigSignalOptions) {
  return [{ ...primary, url }, ...overlays];
}

export function selectedSignalSources(url: string, options: BigWigSignalOptions) {
  const selected = options.selectedSources && new Set(options.selectedSources);
  return signalSources(url, options).filter(({ id, defaultSelected }) =>
    selected ? selected.has(id) : defaultSelected,
  );
}

export function seriesLabel({ label, category }: { label: string; category?: string }) {
  return category ? `${label} · ${category}` : label;
}
