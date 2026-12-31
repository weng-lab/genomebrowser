import { describe, expect, it } from "vitest";
import { createStores, supportedAssemblies } from "../../features/browser/assemblies";
import { assemblyDefinition } from "../../features/browser/assemblyDefinitions";
import { entryFromTrack } from "../../features/collections/trackEntry";

describe("default tracks", () => {
  it("starts mouse sessions with GENCODE M25 basic followed by Mouse cCREs", () => {
    const tracks = createStores("mm10")!.useTrackStore.getState().tracks;
    expect(tracks.map(({ base }) => base.title)).toEqual([
      "Coordinates",
      "GENCODE M25 basic",
      "Mouse cCREs",
    ]);
  });

  it("lists, for every assembly the app supports, its starting tracks as the track modules complete them", () => {
    for (const { id } of supportedAssemblies) {
      const entries = assemblyDefinition(id)!.defaultTracks;
      const [ruler, ...tracks] = createStores(id)!.useTrackStore.getState().tracks;
      expect(ruler.type).toBe("ruler");
      expect(entries.map(entryFromTrack)).toEqual(tracks.map(entryFromTrack));
    }
  });
});
