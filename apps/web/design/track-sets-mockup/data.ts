import conservationFile from "../../features/collections/library/cons100way.json";
import gnomadFile from "../../features/collections/library/gnomad.json";
import type { TrackEntry } from "../../features/collections/schema";
import { trackRow, type TrackRow } from "../../features/collections/views";

// MOCKUP ONLY: made-up collections for the track set design, not part of the app.

export type MockSet = { id: string; title: string };
/** A collection's track, naming the one set it's in, as a `track_set_id` column would. */
export type MockTrack = TrackRow & { setId?: string };
export type MockCollection = { name: string; tracks: MockTrack[]; sets: MockSet[] };

function urlTrack(
  id: string,
  title: string,
  type: "bigwig" | "bigbed",
  color: string,
  metadata: Record<string, string>,
  setId?: string,
): MockTrack {
  const signal = type === "bigwig";
  const entry = {
    type,
    base: { title, display: signal ? "full" : "dense", height: signal ? 50 : 20, color },
    config: { url: `https://example.org/k562/${id}.${signal ? "bw" : "bb"}` },
    metadata: { Biosample: "K562", ...metadata },
  } as TrackEntry;
  return { ...trackRow({ id, collectionId: "k562", entry }), setId };
}

function libraryTracks(
  file: { id: string; tracks: { base: { id: string } }[] },
  setId: string,
): MockTrack[] {
  return file.tracks.map(({ base: { id, ...base }, ...rest }) => ({
    ...trackRow({
      id: `${file.id}::${id}`,
      collectionId: file.id,
      entry: { ...rest, base } as unknown as TrackEntry,
    }),
    setId,
  }));
}

const signal = (target: string) => ({ Assay: "ChIP-seq", Target: target, Output: "Signal" });

/** A user's collection: tracks on their own between two sets of different kinds. */
export const k562: MockCollection = {
  name: "K562 regulation",
  sets: [
    { id: "marks", title: "K562 histone marks" },
    { id: "open", title: "Open chromatin and CTCF" },
  ],
  tracks: [
    urlTrack("rna", "RNA-seq, plus strand", "bigwig", "#2e7d32", {
      Assay: "RNA-seq",
      Output: "Signal",
    }),
    urlTrack("h3k27ac", "H3K27ac", "bigwig", "#e69f00", signal("H3K27ac"), "marks"),
    urlTrack("h3k4me3", "H3K4me3", "bigwig", "#d32f2f", signal("H3K4me3"), "marks"),
    urlTrack("h3k4me1", "H3K4me1", "bigwig", "#f2c14e", signal("H3K4me1"), "marks"),
    urlTrack("polr2a", "POLR2A", "bigwig", "#5260a4", signal("POLR2A")),
    urlTrack(
      "atac",
      "ATAC-seq signal",
      "bigwig",
      "#1f6fe5",
      { Assay: "ATAC-seq", Output: "Signal" },
      "open",
    ),
    urlTrack("ctcf", "CTCF signal", "bigwig", "#7b3fc4", signal("CTCF"), "open"),
    urlTrack(
      "ctcf-peaks",
      "CTCF peaks",
      "bigbed",
      "#7b3fc4",
      { Assay: "ChIP-seq", Target: "CTCF", Output: "Peaks" },
      "open",
    ),
    urlTrack("notes", "Candidate enhancers", "bigbed", "#444444", { Output: "Peaks" }),
  ],
};

/** A Library collection that is one set, as the five marked `addsAsTrackSet` are. */
export const gnomad: MockCollection = {
  name: "gnomAD",
  sets: [{ id: "gnomad", title: "gnomAD" }],
  tracks: libraryTracks(gnomadFile, "gnomad"),
};
export const conservation: MockCollection = {
  name: "Conservation",
  sets: [{ id: "conservation", title: "Conservation" }],
  tracks: libraryTracks(conservationFile, "conservation"),
};
