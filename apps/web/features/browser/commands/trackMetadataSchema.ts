import { builtInTrackFields } from "@weng-lab/genomebrowser/genome";
import { z } from "zod";

/** A stored metadata value: text, a number, true or false, or null. */
export const metadataValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

// Limits on what an agent writes, so one command can't fill a session with metadata.
// Values already on tracks, such as long collection descriptions, aren't limited.

/** A metadata field name an agent sets or removes. */
export const metadataFieldInputSchema = z.string().min(1).max(100);

/** A metadata value an agent sets. */
export const metadataValueInputSchema = z.union([
  z.string().max(1000),
  z.number(),
  z.boolean(),
  z.null(),
]);

/**
 * Fields an agent sets. Refining the whole record, not each key, keeps the message: zod reports
 * a failed key only as an invalid key. Removing a field with a built-in name stays allowed.
 */
const metadataFields = z
  .record(metadataFieldInputSchema, metadataValueInputSchema)
  .refine(
    (fields) => !builtInTrackFields.some((field) => Object.hasOwn(fields, field)),
    `${new Intl.ListFormat("en-US").format(builtInTrackFields)} name a track's built-in values; use another field name`,
  );

// Zod skips __proto__ when building a record, so check the raw fields first.
export const metadataSetInputSchema = z.preprocess((fields, ctx) => {
  if (fields !== null && typeof fields === "object" && Object.hasOwn(fields, "__proto__")) {
    ctx.addIssue({
      code: "custom",
      message: `A field can't be named "__proto__". Choose another name.`,
      params: { reportToAgent: true },
    });
    return z.NEVER;
  }
  return fields;
}, metadataFields);
