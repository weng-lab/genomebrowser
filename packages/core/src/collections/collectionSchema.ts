import { z } from "zod";
import type { AnyTrackModule, ModuleCreateInput } from "../modules/types";

const TrackCollectionBaseSchema = z.strictObject({
  $schema: z.string().min(1).optional(),
  /**
   * The collection format's version. A change to the format increases it, so collections
   * saved or exported in an earlier format can be recognized and migrated.
   */
  version: z.literal(1, { error: "Must be 1, the current collection format version" }),
  assembly: z.string().min(1),
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  /**
   * Metadata fields that group the tracks when the collection opens, outermost first. It's a
   * starting value: people can change the grouping in a track picker.
   */
  grouping: z.array(z.string().min(1)).optional(),
});

export function createTrackCollectionSchema(modules: readonly AnyTrackModule[]) {
  if (modules.length === 0) {
    throw new Error("At least one track module is required to generate a track collection schema");
  }

  const types = new Set<string>();
  for (const module of modules) {
    if (types.has(module.type)) {
      throw new Error(`Duplicate track module type: ${module.type}`);
    }
    types.add(module.type);
  }

  const entries = modules.map((module) =>
    module.createInputSchema.omit({ source: true }).extend({ type: z.literal(module.type) }),
  );

  return TrackCollectionBaseSchema.extend({
    tracks: z.array(
      z.discriminatedUnion(
        "type",
        entries as [(typeof entries)[number], ...Array<(typeof entries)[number]>],
      ),
    ),
  });
}

type CollectionTrack<Module extends AnyTrackModule> = Module extends AnyTrackModule
  ? Omit<ModuleCreateInput<Module>, "source"> & { type: Module["type"] }
  : never;

export type TrackCollection<Modules extends readonly AnyTrackModule[] = readonly AnyTrackModule[]> =
  z.input<typeof TrackCollectionBaseSchema> & {
    tracks: CollectionTrack<Modules[number]>[];
  };
