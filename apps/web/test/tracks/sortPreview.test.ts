import type { TrackSortOption, TrackSortRule } from "@weng-lab/genomebrowser";
import { expect, it } from "vitest";
import { createStores } from "../../features/browser/assemblies";
import { getSortPreview, sortValuesLabel } from "../../features/browser/manageTracks/sortPreview";
import { createTrackSet } from "../../features/browser/manageTracks/trackList";

const field = (label: string): TrackSortOption => ({
  id: label,
  label,
  value: (track) => track.metadata?.[label],
});
const biosample = field("Biosample");
const assay = field("Assay");
const byBiosampleThenAssay: TrackSortRule[] = [
  { option: biosample, direction: "ascending" },
  { option: assay, direction: "ascending" },
];

/**
 * A session's track store with `ruler` (pinned), `genes`, `ccres`, then a Liver set of
 * `liver-k27` and `liver-dnase`, `k562-dnase`, and `hepg2-k4`, which hold a biosample and assay.
 */
function trackStore() {
  const store = createStores("hg38")!.useTrackStore;
  const genes = store.getState().getTrack("genes")!;
  const samples = [
    ["liver-k27", "liver", "H3K27ac"],
    ["liver-dnase", "liver", "DNase"],
    ["k562-dnase", "K562", "DNase"],
    ["hepg2-k4", "HepG2", "H3K4me3"],
  ];
  for (const [id, sample, kind] of samples)
    store.getState().addTrack({
      ...genes,
      base: { ...genes.base, id, title: id },
      metadata: { Biosample: sample, Assay: kind },
    });
  expect(createTrackSet(store, "Liver", ["liver-k27", "liver-dnase"])).toEqual({ ok: true });
  return store;
}

it("orders sets by their first track and says what each block sorts by", () => {
  const store = trackStore();
  const before = store.getState().order;
  const preview = getSortPreview(store.getState(), byBiosampleThenAssay);

  // Pinned first; HepG2 < K562 < liver; the set keeps its order; tracks without values last.
  expect(preview.order).toEqual([
    "ruler",
    "hepg2-k4",
    "k562-dnase",
    "liver-k27",
    "liver-dnase",
    "genes",
    "ccres",
  ]);
  expect(preview.values).toEqual({
    ruler: null,
    genes: "No values",
    ccres: "No values",
    "liver-k27": "liver, H3K27ac",
    "k562-dnase": "K562, DNase",
    "hepg2-k4": "HepG2, H3K4me3",
  });
  // Previewing leaves the store as it was.
  expect(store.getState().order).toBe(before);
});

it("names a missing value, and numbers and true or false by their option", () => {
  const [track] = trackStore()
    .getState()
    .tracks.filter(({ base }) => base.id === "k562-dnase");
  const constant = (label: string, value: number | boolean): TrackSortOption => ({
    id: label,
    label,
    value: () => value,
  });
  const rules = (...options: TrackSortOption[]): TrackSortRule[] =>
    options.map((option) => ({ option, direction: "descending" }));

  expect(sortValuesLabel(track, rules(field("Donor")))).toBe("No Donor");
  expect(sortValuesLabel(track, rules(biosample, field("Donor")))).toBe("K562, No Donor");
  expect(sortValuesLabel(track, rules(field("Donor"), field("Lab")))).toBe("No values");
  expect(sortValuesLabel(track, rules(constant("Replicate", 2), constant("Treated", false)))).toBe(
    "Replicate 2, Treated: no",
  );
  expect(sortValuesLabel(track, rules(constant("Score", Number.NaN)))).toBe("No Score");
  const blank: TrackSortOption = { id: "lab", label: "Lab", value: () => " " };
  expect(sortValuesLabel(track, rules(blank, assay))).toBe("Lab: blank, DNase");
  // The row shows its title already.
  const title: TrackSortOption = { id: "title", label: "Title", value: ({ base }) => base.title };
  expect(sortValuesLabel(track, rules(title))).toBe("");
  expect(sortValuesLabel(track, rules(title, biosample))).toBe("K562");
});

it("keeps the values of a track whose ID is an object key, such as __proto__", () => {
  const store = trackStore();
  const genes = store.getState().getTrack("genes")!;
  store.getState().addTrack({
    ...genes,
    base: { ...genes.base, id: "__proto__", title: "proto" },
    metadata: { Biosample: "K562" },
  });
  const preview = getSortPreview(store.getState(), [{ option: biosample, direction: "ascending" }]);
  // The panel reads the preview after a JSON round trip.
  const values = (JSON.parse(JSON.stringify(preview)) as typeof preview).values;
  expect(Object.hasOwn(values, "__proto__")).toBe(true);
  expect(values["__proto__"]).toBe("K562");
});
