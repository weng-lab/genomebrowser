import {
  createTrackStore,
  defineTrackModule,
  type AnyTrackInstance,
  type TrackMetadata,
} from "@weng-lab/genomebrowser";
import { expect, it } from "vitest";
import { z } from "zod";
import { getTrackSortOptions, sortTracks } from "../features/browser/trackSort";

const track = (id: string, type: string, metadata?: TrackMetadata) =>
  ({ type, base: { id, title: id }, metadata }) as unknown as AnyTrackInstance;
const labels = (tracks: AnyTrackInstance[], pinnedTrackIds: string[] = []) =>
  getTrackSortOptions({
    tracks,
    order: tracks.map(({ base }) => base.id),
    trackSets: [],
    pinnedTrackIds,
  }).map((option) => option.label);

it("offers Track type only when the unpinned tracks have more than one type", () => {
  expect(labels([])).toEqual(["Title"]);
  expect(labels([track("a", "bigwig"), track("b", "bigwig")])).toEqual(["Title"]);
  expect(labels([track("a", "bigwig"), track("b", "gene")])).toEqual(["Title", "Track type"]);
  const ruler = track("ruler", "ruler");
  expect(labels([ruler, track("a", "bigwig"), track("b", "bigwig")], ["ruler"])).toEqual(["Title"]);
});

it.each([
  ["one tagged track, since no value counts as one", [{ v: true }, undefined], ["v"]],
  ["one value on every track", [{ v: "ATAC" }, { v: "ATAC" }], []],
  ["null alongside no value", [{ v: null }, undefined], []],
  ["a number and the same text", [{ v: 1 }, { v: "1" }], ["v"]],
])("offers a metadata field by its unpinned values: %s", (_, records, offered) => {
  const tracks = records.map((metadata, index) => track(`t${index}`, "bigwig", metadata));
  expect(labels(tracks)).toEqual(["Title", ...offered]);
});

it("leaves out a metadata field whose only different value is on a pinned track", () => {
  const tracks = [
    track("pinned", "bigwig", { Assay: "RNA" }),
    track("a", "bigwig", { Assay: "ATAC" }),
    track("b", "bigwig", { Assay: "ATAC" }),
  ];
  expect(labels(tracks, ["pinned"])).toEqual(["Title"]);
});

it("lists metadata fields after Title and Track type, named as typed, in natural order", () => {
  const metadata = { "rep 10": 1, biosample_term_name: "K562", "rep 2": 1, Assay: "ATAC" };
  const tracks = [track("a", "bigwig", metadata), track("b", "gene")];
  expect(labels(tracks)).toEqual([
    "Title",
    "Track type",
    "Assay",
    "biosample_term_name",
    "rep 2",
    "rep 10",
  ]);
});

it("treats a field named like an object built-in as missing on tracks without it", () => {
  // Every object inherits names such as `constructor`, so a track without the field has none.
  const missing = [track("a", "bigwig", { constructor: null }), track("b", "bigwig", {})];
  expect(labels(missing)).toEqual(["Title"]);

  const signalModule = defineTrackModule({
    type: "signal",
    configSchema: z.object({ url: z.string() }),
    fetch: async () => null,
    render: { full: () => null },
  });
  const records: [string, TrackMetadata][] = [
    ["a", { constructor: "b" }],
    ["b", {}],
    ["c", { constructor: "a" }],
  ];
  const trackStore = createTrackStore({
    modules: [signalModule],
    tracks: records.map(([id, metadata]) =>
      signalModule.create({ base: { id, title: id }, config: { url: "YOUR_URL_HERE" }, metadata }),
    ),
  });
  expect(sortTracks(trackStore, [{ field: "meta:constructor" }])).toEqual({ ok: true });
  expect(trackStore.getState().order).toEqual(["c", "a", "b"]);
});
