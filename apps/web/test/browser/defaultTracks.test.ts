import { describe, expect, it } from "vitest";
import { createStores, supportedAssemblies } from "../../features/browser/assemblies";
import { startingDefaultTracks } from "../../features/collections/defaultTracks";
import { entryFromTrack } from "../../features/collections/trackEntry";

describe("startingDefaultTracks", () => {
  it("starts mouse sessions with GENCODE M25 basic followed by Mouse cCREs", () => {
    const tracks = createStores("mm10")!.useTrackStore.getState().tracks;
    expect(tracks.map(({ base }) => base.title)).toEqual([
      "Coordinates",
      "GENCODE M25 basic",
      "Mouse cCREs",
    ]);
  });

  it("lists, for every assembly the app supports, its starting tracks as the track modules complete them", () => {
    expect(Object.keys(startingDefaultTracks)).toEqual(supportedAssemblies.map(({ id }) => id));
    for (const [assembly, entries] of Object.entries(startingDefaultTracks)) {
      const [ruler, ...tracks] = createStores(assembly)!.useTrackStore.getState().tracks;
      expect(ruler.type).toBe("ruler");
      expect(entries).toEqual(tracks.map(entryFromTrack));
    }
  });
});
