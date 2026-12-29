import { expect, it } from "vitest";
import { createStores } from "../../features/browser/assemblies";
import { libraryCollections, readLibraryCollection } from "../../features/collections/library";
import { loadTracks } from "../../features/collections/loadTracks";
import type { TrackEntry } from "../../features/collections/schema";
import { editEntry } from "../../features/collections/trackEdits";
import { entryWithVersion, sessionVersions } from "../../features/collections/trackVersions";

// Which versions are the same decides what every row's check, mark, and removal do, and depends on
// each track type's defaults and on heights that drawing sets, which jsdom doesn't draw.

/** A session's track store with `entry` added to it, and how the session stands with `entry`. */
function addToSession(entry: TrackEntry) {
  const { useTrackStore } = createStores("hg38")!;
  const outcome = loadTracks(useTrackStore, [{ entry, library: true }]);
  if (!outcome.ok) throw new Error(outcome.error);
  return {
    update: (update: { base?: object; config?: object }) =>
      expect(useTrackStore.getState().updateTrack(outcome.ids[0], update)).toMatchObject({
        ok: true,
      }),
    versions: () => sessionVersions(useTrackStore.getState().tracks)(entry),
    track: () => useTrackStore.getState().tracks.find(({ base }) => base.id === outcome.ids[0])!,
  };
}

it("shows a track of each type in the Library as this version once it's added", async () => {
  // The files leave out settings at their defaults, which the session's track has.
  const read = await Promise.all(
    libraryCollections("hg38").map(({ id }) => readLibraryCollection(id)),
  );
  const starting = new Set(
    createStores("hg38")!
      .useTrackStore.getState()
      .tracks.map(({ config }) => (config as { url?: string }).url),
  );
  const byType = new Map(
    read
      .flatMap(({ tracks }) => tracks)
      .filter(({ entry }) => !starting.has(entry.config.url as string))
      .map(({ entry }) => [entry.type, entry]),
  );
  expect(byType.size).toBeGreaterThan(5);
  for (const [type, entry] of byType)
    expect([type, addToSession(entry).versions().state]).toEqual([type, "this"]);
});

it("tells versions apart by the height people set, not by one that drawing sets", () => {
  const url = "https://example.org/track";
  const base = { title: "Track", display: "full", height: 50, color: "#000000" };
  const signal = addToSession({ type: "bigwig", base, config: { url } });
  signal.update({ base: { height: 80 } });
  expect(signal.versions()).toMatchObject({ state: "other", differing: [["height"]] });

  // Genes grow with the rows in view; the height of a row is what people set.
  const genes = addToSession({ type: "gene", base, config: { url } });
  genes.update({ base: { height: 400 } });
  expect(genes.versions().state).toBe("this");
  genes.update({ config: { rowHeight: 30 } });
  expect(genes.versions()).toMatchObject({ state: "other", differing: [["height"]] });
});

it("keeps a collection track's rows when it saves the session's row height", () => {
  // Five rows of 12 pixels, which the session has at 30 pixels and draws 400 tall.
  const entry = {
    type: "gene",
    base: { title: "Genes", display: "full", height: 60, color: "#000000" },
    config: { url: "https://example.org/genes", rowHeight: 12 },
  };
  const session = addToSession(entry);
  session.update({ base: { height: 400 }, config: { rowHeight: 30 } });
  const saved = entryWithVersion(entry, session.track());
  expect(saved).toMatchObject({ base: { height: 150 }, config: { rowHeight: 30 } });
  // So a height typed in the table still divides among the five.
  expect(editEntry(saved, { height: 100 }).config.rowHeight).toBe(20);
});

it("reads a color as the same in uppercase, as spreadsheets may give it, and lowercase", () => {
  const url = "https://example.org/track";
  const base = { title: "Track", display: "full", height: 50, color: "#ff00aa" };
  const signal = addToSession({ type: "bigwig", base, config: { url } });
  signal.update({ base: { color: "#FF00AA" }, config: { clampIndicatorColor: "#FF0000" } });
  expect(signal.versions().state).toBe("this");
  signal.update({ base: { color: "#FF00AB" } });
  expect(signal.versions()).toMatchObject({ state: "other", differing: [["color"]] });

  // MethylC has a color for each channel, within its settings.
  const strand = { cpg: { url }, chg: { url }, chh: { url }, depth: { url } };
  const urls = { plusStrand: strand, minusStrand: strand };
  const methylation = addToSession({
    type: "methylc",
    base: { ...base, display: "split" },
    config: { urls },
  });
  const { colors } = methylation.track().config as { colors: Record<string, string> };
  const cased = (change: (color: string) => string) =>
    Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, change(color)]));
  methylation.update({ config: { colors: cased((color) => color.toUpperCase()) } });
  expect(methylation.versions().state).toBe("this");
  methylation.update({ config: { colors: cased(() => "#123456") } });
  expect(methylation.versions()).toMatchObject({ state: "other", differing: [["settings"]] });
});
