import { describe, expect, it } from "vitest";
import { compileTrackCollections } from "../src/TrackSelect/collection/collectionCompilation";
import {
  createTrackSelectSession,
  trackSelectReducer,
} from "../src/TrackSelect/session/trackSelectSession";

const compiledCollections = compileTrackCollections([
  {
    id: "signals",
    version: 1,
    assembly: "hg38",
    tracks: ["one", "two", "three"].map((id) => ({
      type: "signal",
      base: { id, title: id },
      config: {},
    })),
  },
]);

function failedDraft(trackIds: string[]) {
  const tracks = trackIds.map((id) => ({ base: { id } }));
  const session = createTrackSelectSession({ compiledCollections, tracks });
  return trackSelectReducer(session, { type: "submitFailed", error: "Store rejected the update" });
}

// The dialog can mask a submit error, and the store can start above the picker's limit.
describe("Track Select draft limits", () => {
  it("keeps the draft and submit error after dismissing the limit, then clears the error on Reset", () => {
    const draft = failedDraft(["signals::one"]);
    const rejected = trackSelectReducer(draft, {
      type: "selectionChanged",
      compiledCollections,
      selectedIds: new Set(["signals::one", "signals::two"]),
      maxTracks: 1,
    });
    expect(rejected.limitDialogOpen).toBe(true);

    const dismissed = trackSelectReducer(rejected, { type: "limitDismissed" });
    expect(dismissed.limitDialogOpen).toBe(false);
    expect(dismissed.selectedTrackIds).toEqual(["signals::one"]);
    expect(dismissed.submitError).toBe("Store rejected the update");

    const reset = trackSelectReducer(dismissed, {
      type: "reset",
      defaultTrackIds: ["signals::two"],
    });
    expect(reset.selectedTrackIds).toEqual(["signals::two"]);
    expect(reset.submitError).toBeUndefined();
  });

  it("accepts a smaller selection and clears the error even while still over the limit", () => {
    const draft = failedDraft(["signals::one", "signals::two", "signals::three"]);
    const smaller = trackSelectReducer(draft, {
      type: "selectionChanged",
      compiledCollections,
      selectedIds: new Set(["signals::one", "signals::three"]),
      maxTracks: 1,
    });
    expect(smaller.limitDialogOpen).toBe(false);
    expect(smaller.selectedTrackIds).toEqual(["signals::one", "signals::three"]);
    expect(smaller.submitError).toBeUndefined();
  });
});
