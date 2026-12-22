import { validateTrackIds } from "@weng-lab/genomebrowser/track-order";
import { z } from "zod";
import type { TrackSet } from "@weng-lab/genomebrowser";
import { regionSchema } from "./region";
import { regionGroupSchema } from "./regions/regionGroupSchema";
import { hexColorSchema } from "../../platform/color";

const highlightStyleSchema = z.strictObject({
  color: z.string().min(1),
  opacity: z.number().min(0).max(1).optional(),
  type: z.enum(["filled", "outlined"]).optional(),
});

const trackConfigSchema = z.record(z.string(), z.json());

export const snapshotTrackSchema = z.strictObject({
  type: z.string().min(1),
  base: z.strictObject({
    id: z.string().min(1),
    title: z.string().min(1),
    display: z.string().min(1),
    height: z.number().positive(),
    color: hexColorSchema,
  }),
  config: trackConfigSchema,
  source: z.enum(["host", "user"]),
  // Tracks saved before metadata, and tracks without any, have none.
  metadata: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional(),
});

/** Reopen tracks saved while the conservation preview used its own module type. */
export function upgradePreviewBigWig<
  T extends { type: string; config: z.infer<typeof trackConfigSchema> },
>(track: T): T {
  if (track.type !== "bigwig-signal") return track;
  const { sources, assembly, selectedSources, defaultHeight, ...display } = track.config;
  if (!Array.isArray(sources) || typeof assembly !== "string") return track;
  const [first, ...overlays] = sources;
  if (!first || typeof first !== "object" || Array.isArray(first) || typeof first.url !== "string")
    return track;
  const { url, ...primary } = first;
  return {
    ...track,
    type: "bigwig",
    config: {
      ...display,
      url,
      signal: {
        assembly,
        primary,
        overlays,
        ...(selectedSources !== undefined && { selectedSources }),
        ...(defaultHeight !== undefined && { defaultHeight }),
      },
    },
  };
}

/**
 * Serializable browser, track, and saved-region group configuration. `browser.assembly`
 * is the snapshot's only assembly value. Runtime store state, actions, and
 * registered modules are not part of a snapshot.
 */
export const browserSnapshotSchema = z
  .strictObject({
    version: z.literal(1),
    browser: z.strictObject({
      assembly: z.string().min(1),
      region: regionSchema,
      basePairDetail: z.strictObject({ maxVisibleBases: z.number().int().positive() }),
      marginWidth: z.number().positive(),
      trackWidth: z.number().positive(),
      fontSize: z.number().positive(),
      titleSize: z.number().positive(),
      highlights: z.array(
        highlightStyleSchema.extend({
          id: z.string().min(1),
          // Highlights saved before names, and drawn ones, show their ID instead.
          name: z.string().min(1).optional(),
          hidden: z.boolean().optional(),
          region: z
            .strictObject({
              chromosome: z.string().min(1).optional(),
              start: z.number().int(),
              end: z.number().int(),
            })
            .refine((region) => region.end > region.start, "end must exceed start"),
        }),
      ),
      selectionMode: z.enum(["pan", "zoom", "highlight"]),
      selectionHighlight: highlightStyleSchema,
    }),
    tracks: z
      .array(snapshotTrackSchema.overwrite(upgradePreviewBigWig))
      .superRefine((tracks, context) => {
        const result = validateTrackIds(tracks);
        if (!result.ok) context.addIssue({ code: "custom", message: result.error });
      }),
    pinnedTrackIds: z.array(z.string().min(1)),
    // Sessions saved before region groups have none.
    regionGroups: z.array(regionGroupSchema).default([]),
    // Omitted fields describe older sessions and an empty track-set/visibility state.
    trackSets: z
      .array(
        z.strictObject({
          id: z.string().min(1),
          title: z.string().trim().min(1),
          trackIds: z.array(z.string().min(1)).min(1),
          visible: z.boolean(),
          allowTrackTransfer: z.boolean().optional(),
        }) satisfies z.ZodType<TrackSet>,
      )
      .optional(),
    hiddenTrackIds: z.array(z.string().min(1)).optional(),
  })
  .superRefine((snapshot, context) => {
    const trackIds = new Set(snapshot.tracks.map((track) => track.base.id));
    const trackSetIds = new Set<string>();
    const members = new Set<string>();
    for (const [index, trackSet] of (snapshot.trackSets ?? []).entries()) {
      if (trackSetIds.has(trackSet.id) || trackIds.has(trackSet.id)) {
        context.addIssue({
          code: "custom",
          path: ["trackSets", index, "id"],
          message: "Track set IDs must be unique and differ from track IDs",
        });
      }
      trackSetIds.add(trackSet.id);
      for (const [childIndex, id] of trackSet.trackIds.entries()) {
        if (!trackIds.has(id) || members.has(id)) {
          context.addIssue({
            code: "custom",
            path: ["trackSets", index, "trackIds", childIndex],
            message:
              "Each track set member must be an existing track belonging to only one track set",
          });
        }
        members.add(id);
      }
    }
    const hidden = new Set<string>();
    for (const [index, id] of (snapshot.hiddenTrackIds ?? []).entries()) {
      if (!trackIds.has(id) || hidden.has(id)) {
        context.addIssue({
          code: "custom",
          path: ["hiddenTrackIds", index],
          message: "Hidden track IDs must be unique existing tracks",
        });
      }
      hidden.add(id);
    }
  });

export type BrowserSnapshot = z.infer<typeof browserSnapshotSchema>;
