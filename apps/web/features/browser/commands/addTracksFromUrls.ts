import { z } from "zod";
import { hexColorSchema } from "../../../platform/color";
import {
  bigBedPresetSchema,
  trackFileNameSchema,
  trackVisibilitySchema,
  urlTrackTypeSchema,
  type MethylCChannel,
} from "../urlTrackTypes";
import { defineBrowserCommand } from "./define";
import { metadataSetInputSchema } from "./trackMetadataSchema";

const fileUrl = z.string().min(1);
const files = z
  .strictObject({
    index: fileUrl
      .optional()
      .describe("bam: URL of the BAI index. Omit to use the BAM URL with .bai added."),
    twoBit: fileUrl
      .optional()
      .describe(
        "dynseq, and optionally bam: URL of a 2bit reference sequence for the session's assembly. Omit for dynseq to use the assembly's reference from UCSC.",
      ),
    ...Object.fromEntries(
      trackFileNameSchema.options
        .filter((name) => name !== "index" && name !== "twoBit")
        .map((name) => [name, fileUrl.optional()]),
    ),
  })
  .describe(
    "The track's files besides its main one, by name. methylc names each of its BigWig files instead of url: at least one of cpgPlus, cpgMinus, chgPlus, chgMinus, chhPlus, chhMinus, depthPlus, and depthMinus (plus- and minus-strand CpG, CHG, CHH, and read depth).",
  );

const track = z.strictObject({
  assembly: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The file's assembly. Omit to use the session's assembly. A different assembly refuses the entire batch.",
    ),
  url: z
    .string()
    .min(1)
    .optional()
    .describe("Absolute HTTP or HTTPS URL of the main file. Every type needs one but methylc."),
  files: files.optional(),
  type: urlTrackTypeSchema
    .optional()
    .describe(
      "Track type. Omit to infer it from the files named, such as methylc's, or a BigWig file with a twoBit reference (dynseq), or else from the URL's file extension.",
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Track title. Omit to use the file name without its extension."),
  bedSchema: bigBedPresetSchema
    .optional()
    .describe(
      "bigbed only: the standard BED columns to read, such as bed6 for UCSC's `bigBed 6`. Omit to choose them from the file's header.",
    ),
  color: hexColorSchema
    .optional()
    .describe("Track color as #RRGGBB. Omit for the type's default color."),
  colors: z
    .strictObject({
      cpg: hexColorSchema.optional(),
      chg: hexColorSchema.optional(),
      chh: hexColorSchema.optional(),
      depth: hexColorSchema.optional(),
    } satisfies Record<MethylCChannel, unknown>)
    .optional()
    .describe(
      "methylc only, in place of color: each channel's color as #RRGGBB, of cpg, chg, chh, and depth (read depth). A channel left out keeps its own color.",
    ),
  height: z
    .number()
    .positive()
    .optional()
    .describe(
      "Track height in pixels; omit for the type's default. bigwig, dynseq, and methylc need at least 20. bigbed, gene, and ccre-bigbed keep their number of rows, which grow with it. bam ignores it, sizing itself from its sections.",
    ),
  visibility: trackVisibilitySchema
    .optional()
    .describe(
      "UCSC visibility, shown as the nearest display the track type has. Omit for the type's default display.",
    ),
  metadata: metadataSetInputSchema
    .optional()
    .describe(
      'Fields describing the track, such as { "Cell type": "K562", "Assay": "ChIP-seq" }. Values are text, numbers, true or false, or null. "id", "title", and "type" are reserved for the track\'s own values. "__proto__" is also reserved.',
    ),
});

export const addTracksFromUrls = defineBrowserCommand({
  name: "add_tracks_from_urls",
  description:
    "Add one or more tracks from the URLs of hosted genomic files, after checking that the browser can read each one. Types: bigwig (.bw, .bigWig), bigbed (.bb, .bigBed), bam (.bam, with a BAI index), gene (a BigGenePred BigBed file), ccre-bigbed (an ENCODE cCRE BigBed file), dynseq (a BigWig file of per-base scores, drawn as reference letters with a 2bit reference), and methylc (up to eight BigWig files of methylation by context and strand, named in files). The type is inferred from the files named, then from the file extension; pass type for gene and cCRE files, or when the URL has no such extension. Plain-text BED, bedGraph, and WIG files cannot be added; convert them to BigBed or BigWig first. Each track can also be given a color (methylc: a color per channel), a height, a UCSC visibility, the BED columns of a BigBed file, and metadata fields, which have a size limit per track. Some curated files can only be added from the Library. If a URL matches one, use add_collection_tracks with the IDs returned in the error. The host must support byte-range requests and allow the browser to fetch the file (CORS). Adds every track or none: if any cannot be added, nothing is added and the error gives each failing URL with its reason. The tracks are added below the others, in the order given, unless the session lacks room for all of them, and the reply waits until the session has saved them, so other tools see them. Returns each track's ID, title, and type, in order.",
  params: z.strictObject({
    tracks: z.array(track).min(1).describe("The tracks to add, in order."),
  }),
  // Checks of a large batch or a slow host can take more than five seconds. MCP clients built
  // on the official SDKs stop waiting for a request after 60 seconds by default.
  timeoutMs: 45_000,
  changesSession: true,
  result: z.strictObject({
    tracks: z.array(
      z.strictObject({ id: z.string(), title: z.string(), type: urlTrackTypeSchema }),
    ),
  }),
  async run({ addTracksFromUrls }, { tracks }, signal) {
    const outcome = await addTracksFromUrls(tracks, signal);
    if (outcome.ok) return { ok: true, value: { tracks: outcome.tracks } };
    // The error names each failing URL, so the agent needs no list beside it.
    return { ok: false, code: outcome.code, error: outcome.error };
  },
});
