import { z } from "zod";

/**
 * Six-digit hex colors, such as `#1f6fe5`, used by persisted snapshots, region groups, and
 * track color validation. Highlights saved through the sessions API may still hold any CSS
 * color, so code that passes a stored color to hex-only helpers checks `isHexColor` first.
 */
export const hexColorPattern = /^#[0-9a-f]{6}$/i;

/** Why a color was refused. */
export const hexColorMessage = "Expected a color in #RRGGBB format";

export const isHexColor = (value: string) => hexColorPattern.test(value);

export const hexColorSchema = z.string().regex(hexColorPattern, hexColorMessage);
