import type { BedSchemaKey } from "@weng-lab/genomebrowser-tracks/shared";
import { z } from "zod";

/**
 * Track types a file URL can be added as, named by their track module types. Types that read the
 * same type of file are listed together, as menus group them.
 */
export const urlTrackTypeSchema = z.enum([
  "bigwig",
  "dynseq",
  "methylc",
  "bigbed",
  "gene",
  "ccre-bigbed",
  "bam",
]);

export type UrlTrackType = z.infer<typeof urlTrackTypeSchema>;

/**
 * UCSC's track visibilities, which a request maps to the nearest display its track type has.
 * UCSC's `hide` isn't one, since tracks can't be hidden: a request without one gets the type's
 * default display.
 */
export const trackVisibilitySchema = z.enum(["dense", "squish", "pack", "full"]);

export type TrackVisibility = z.infer<typeof trackVisibilitySchema>;

/** The BigBed presets made only of standard BED columns, which a request can choose. */
export const bigBedPresetSchema = z.enum([
  "bed3",
  "bed4",
  "bed5",
  "bed6",
  "bed9",
] as const satisfies readonly BedSchemaKey[]);

export type BigBedPreset = z.infer<typeof bigBedPresetSchema>;

/** What each type shows, which names it wherever tracks are listed, added, or searched. */
export const urlTrackTypeLabels: Record<UrlTrackType, string> = {
  bigwig: "Signal",
  dynseq: "Base scores (dynseq)",
  methylc: "Methylation (methylC)",
  bigbed: "Regions",
  gene: "Genes (bigGenePred)",
  "ccre-bigbed": "cCREs",
  bam: "Alignments",
};

/** The type of file each type reads. A bigGenePred file is a BigBed file with gene columns. */
export const urlTrackFileTypes: Record<UrlTrackType, string> = {
  bigwig: "BigWig",
  dynseq: "BigWig",
  methylc: "BigWig",
  bigbed: "BigBed",
  gene: "BigBed",
  "ccre-bigbed": "BigBed",
  bam: "BAM",
};

/** The type a table's cell names, by its label or its ID, in any case. */
export function typeNamed(name: string) {
  const named = name.trim().toLowerCase();
  return urlTrackTypeSchema.options.find(
    (type) => type === named || urlTrackTypeLabels[type].toLowerCase() === named,
  );
}

/** MethylC's channels: methylation in each context, and read depth. Each has a color of its own. */
export const methylCChannelSchema = z.enum(["cpg", "chg", "chh", "depth"]);

export type MethylCChannel = z.infer<typeof methylCChannelSchema>;

/** How tables and forms name each methylC channel. */
export const methylCChannelLabels: Record<MethylCChannel, string> = {
  cpg: "CpG",
  chg: "CHG",
  chh: "CHH",
  depth: "Depth",
};

/** A methylC track's colors, by channel. A channel left out keeps its own. */
export type ChannelColors = Partial<Record<MethylCChannel, string>>;

/**
 * MethylC's files, one BigWig per channel and strand, with the strand and channel whose setting
 * holds each one's URL.
 */
export const methylCFileChannels = [
  ["cpgPlus", "plusStrand", "cpg"],
  ["cpgMinus", "minusStrand", "cpg"],
  ["chgPlus", "plusStrand", "chg"],
  ["chgMinus", "minusStrand", "chg"],
  ["chhPlus", "plusStrand", "chh"],
  ["chhMinus", "minusStrand", "chh"],
  ["depthPlus", "plusStrand", "depth"],
  ["depthMinus", "minusStrand", "depth"],
] as const satisfies readonly [TrackFileName, "plusStrand" | "minusStrand", MethylCChannel][];

/**
 * The names of a track's files besides its main one, as table cells, track lines, and agents name
 * them: a BAM file's BAI `index`, a `twoBit` reference sequence, and methylC's eight BigWig files,
 * one per channel and strand.
 */
export const trackFileNameSchema = z.enum([
  "index",
  "twoBit",
  "cpgPlus",
  "cpgMinus",
  "chgPlus",
  "chgMinus",
  "chhPlus",
  "chhMinus",
  "depthPlus",
  "depthMinus",
]);

export type TrackFileName = z.infer<typeof trackFileNameSchema>;

/** A track's files besides its main one, by name. */
export type TrackFiles = Partial<Record<TrackFileName, string>>;

/**
 * What each type reads: whether it has a main file, which a bare URL names, and its other files.
 * MethylC has no main file; every one of its files is named.
 */
export const typeFiles: Record<UrlTrackType, { main: boolean; others: readonly TrackFileName[] }> =
  {
    bigwig: { main: true, others: [] },
    bigbed: { main: true, others: [] },
    gene: { main: true, others: [] },
    "ccre-bigbed": { main: true, others: [] },
    bam: { main: true, others: ["index", "twoBit"] },
    dynseq: { main: true, others: ["twoBit"] },
    methylc: { main: false, others: methylCFileChannels.map(([name]) => name) },
  };

/** How messages and fields name each file. */
export const trackFileLabels: Record<TrackFileName, string> = {
  index: "BAI index",
  twoBit: "2bit reference",
  cpgPlus: "CpG, plus strand",
  cpgMinus: "CpG, minus strand",
  chgPlus: "CHG, plus strand",
  chgMinus: "CHG, minus strand",
  chhPlus: "CHH, plus strand",
  chhMinus: "CHH, minus strand",
  depthPlus: "Depth, plus strand",
  depthMinus: "Depth, minus strand",
};
