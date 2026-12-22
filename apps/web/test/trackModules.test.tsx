import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { takesHeight } from "../features/browser/trackModules";
import { TrackSettingsForm } from "../features/collections/components/TrackSettingsForm";
import { libraryCollections, readLibraryCollection } from "../features/collections/library";
import type { TrackEntry } from "../features/collections/schema";
import { entryTrack } from "../features/collections/trackEdits";

const url = "https://example.org/file";
const custom: Pick<TrackEntry, "type" | "config">[] = [
  { type: "bigwig", config: { url } },
  { type: "dynseq", config: { url, twoBitUrl: url } },
  { type: "bam", config: { url, indexUrl: url } },
];

// The table offers a height for the types it lists as taking one, and the settings form is where
// each type decides. A type added to either has to be in both.
it("offers a height in the table for exactly the types whose settings have one", async () => {
  const entries = new Map<string, TrackEntry>();
  for (const { type, config } of custom)
    entries.set(type, {
      type,
      base: { title: type, display: "full", height: 80, color: "#2266aa" },
      config,
    });
  for (const { id } of libraryCollections())
    for (const { entry } of (await readLibraryCollection(id)).tracks)
      if (!entries.has(entry.type)) entries.set(entry.type, entry);

  const offered = new Map<string, boolean>();
  const shown = new Map<string, boolean>();
  for (const [type, entry] of entries) {
    const track = entryTrack(entry, type);
    if (!track) throw new Error(`The app can't read this ${type} track`);
    const form = renderToStaticMarkup(
      <TrackSettingsForm
        track={track}
        typeLabel={type}
        others={0}
        onUpdate={() => ({ ok: true })}
      />,
    );
    shown.set(type, /<label[^>]*>Height</.test(form));
    offered.set(type, takesHeight(type));
  }
  expect(Object.fromEntries(offered)).toEqual(Object.fromEntries(shown));
  expect(new Set(shown.values())).toEqual(new Set([true, false]));
});
