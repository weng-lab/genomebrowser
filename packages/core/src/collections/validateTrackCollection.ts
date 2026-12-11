import type { z } from "zod";
import { isBuiltInTrackField, trackMetadataFields } from "../modules/trackMetadata";
import type { AnyTrackModule } from "../modules/types";
import { createTrackCollectionSchema } from "./collectionSchema";
import type { TrackCollection } from "./collectionSchema";

function formatZodError(error: z.ZodError) {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "collection"}: ${issue.message}`)
    .join("; ");
}

function parseTrackCollection<Modules extends readonly AnyTrackModule[]>(
  input: unknown,
  modules: Modules,
) {
  const result = createTrackCollectionSchema(modules).safeParse(input);

  if (!result.success) {
    throw new Error(`Track collection is invalid: ${formatZodError(result.error)}`);
  }

  // Execute module schemas to validate, but discard their track output so creation
  // transforms authored values rather than transforming already-parsed values.
  return { ...result.data, tracks: (input as TrackCollection<Modules>).tracks };
}

function validateGrouping(collection: TrackCollection, errors: string[]) {
  const fields = new Set(trackMetadataFields(collection.tracks));
  const seen = new Set<string>();
  collection.grouping?.forEach((field, index) => {
    if (seen.has(field)) {
      errors.push(`grouping.${index} repeats "${field}"`);
    } else if (isBuiltInTrackField(field)) {
      errors.push(`grouping.${index} names the built-in field "${field}", not a metadata field`);
    } else if (!fields.has(field)) {
      errors.push(`grouping.${index} names "${field}", which no track has in its metadata`);
    }
    seen.add(field);
  });
}

export function validateTrackCollection<const Modules extends readonly AnyTrackModule[]>(
  input: unknown,
  modules: Modules,
): TrackCollection<Modules> {
  const collection = parseTrackCollection(input, modules);
  const errors: string[] = [];

  const trackIds = new Set<string>();
  collection.tracks.forEach((track, index) => {
    if (trackIds.has(track.base.id)) {
      errors.push(`tracks.${index}.base.id duplicates "${track.base.id}"`);
    }
    trackIds.add(track.base.id);
  });
  validateGrouping(collection, errors);

  if (errors.length > 0) {
    throw new Error(`Track collection is invalid: ${errors.join("; ")}`);
  }

  return collection;
}
