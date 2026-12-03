import { z } from "zod";
import type { AnyTrackModule, ModuleCreateInput } from "../modules/types";

const TrackCollectionColumnSchema = z.strictObject({
  field: z.string().min(1),
  label: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  width: z.number().positive().optional(),
  hidden: z.boolean().optional(),
});

const TrackCollectionViewSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1).optional(),
  columns: z.array(TrackCollectionColumnSchema).min(1),
  grouping: z.array(z.string().min(1)).default([]),
  leaf: z.string().min(1).default("title"),
});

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
  views: z.array(TrackCollectionViewSchema).min(1).optional(),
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

export type TrackCollectionColumn = z.infer<typeof TrackCollectionColumnSchema>;
export type TrackCollectionView = z.infer<typeof TrackCollectionViewSchema>;
type CollectionTrack<Module extends AnyTrackModule> = Module extends AnyTrackModule
  ? Omit<ModuleCreateInput<Module>, "source"> & { type: Module["type"] }
  : never;

export type TrackCollection<Modules extends readonly AnyTrackModule[] = readonly AnyTrackModule[]> =
  z.input<typeof TrackCollectionBaseSchema> & {
    tracks: CollectionTrack<Modules[number]>[];
  };
