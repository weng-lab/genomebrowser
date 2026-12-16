import { z } from "zod";

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Expected a six-digit hexadecimal color in #RRGGBB format");

// Generic sources may also be relative or resolved by the host.
export const sourceUrlSchema = z.string().min(1);
export const httpUrlSchema = z.url({ protocol: /^https?$/ });

export const clampIndicatorSchema = z.object({
  showClampIndicators: z.boolean().default(true),
  clampIndicatorColor: hexColorSchema.default("#ff0000"),
});
export type ClampIndicatorConfig = z.output<typeof clampIndicatorSchema>;
