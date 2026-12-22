import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { httpUrlSchema } from "../shared/schemas";

export const windows = ["mean", "max", "min", "extrema"] as const;
export const graphTypes = ["bar", "points"] as const;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const sourceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: z.string().min(1).optional(),
  color,
  url: httpUrlSchema,
  defaultSelected: z.boolean().default(true),
});

const yRange = z
  .object({ min: z.number().optional(), max: z.number().optional() })
  .refine(({ min, max }) => min === undefined || max === undefined || min < max, {
    error: "Minimum must be less than maximum.",
  });

export const signalConfigSchema = z.object({
  assembly: fetchOnChange(z.string().min(1)),
  sources: fetchOnChange(
    z
      .array(sourceSchema)
      .min(1)
      .refine(
        (sources) => new Set(sources.map(({ id }) => id)).size === sources.length,
        "Signal sources must have unique IDs.",
      ),
  ),
  selectedSources: fetchOnChange(z.array(z.string()).optional()),
  defaultHeight: z.number().min(20).default(50),
  defaultRange: yRange.optional(),
  yRange: yRange.optional(),
  negativeColor: color.optional(),
  graphType: z.enum(graphTypes).default("bar"),
  windowing: z.enum(windows).default("mean"),
  smoothing: z.number().int().min(0).max(16).default(0),
  referenceLine: z.number().optional(),
});

export type SignalConfig = z.output<typeof signalConfigSchema>;
export type SignalSource = SignalConfig["sources"][number];
export type SignalWindow = SignalConfig["windowing"];

export function selectedSignalSources(config: SignalConfig) {
  const selected = config.selectedSources && new Set(config.selectedSources);
  return config.sources.filter(({ id, defaultSelected }) =>
    selected ? selected.has(id) : defaultSelected,
  );
}

export function seriesLabel({ label, category }: { label: string; category?: string }) {
  return category ? `${label} · ${category}` : label;
}
