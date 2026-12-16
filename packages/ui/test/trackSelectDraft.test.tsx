// @vitest-environment jsdom

import { createTrackStore, defineTrackModule } from "@weng-lab/genomebrowser";
import type { TrackCollection } from "@weng-lab/genomebrowser";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { TrackSelect } from "../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const signalModule = defineTrackModule({
  type: "signal",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: () => null },
});

function collection(collectionId: string, trackIds: string[]): TrackCollection {
  return {
    id: collectionId,
    version: 1,
    assembly: "hg38",
    tracks: trackIds.map((id) => ({ type: "signal", base: { id, title: id }, config: {} })),
  };
}

it("commits both track removals made before the next render", () => {
  const store = createTrackStore({ modules: [signalModule] });
  const onCommittedTrackIds = vi.fn<(trackIds: readonly string[]) => void>();
  const onClose = vi.fn<() => void>();
  const initialTrackIds = ["alpha::one", "beta::other", "alpha::two"];
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(() => root.unmount()));
  act(() => {
    root.render(
      <TrackSelect
        open
        useTrackStore={store}
        trackCollections={[collection("alpha", ["one", "two"]), collection("beta", ["other"])]}
        initialTrackIds={initialTrackIds}
        onCommittedTrackIds={onCommittedTrackIds}
        onClose={onClose}
      />,
    );
  });

  const alpha = [...document.querySelectorAll('[role="treeitem"]')].find(
    (item) => item.textContent === "alpha",
  )!;
  act(() => {
    alpha.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  act(() => {
    document.querySelector<HTMLButtonElement>('[aria-label="Remove one"]')!.click();
    document.querySelector<HTMLButtonElement>('[aria-label="Remove two"]')!.click();
  });
  expect(store.getState().order).toEqual(initialTrackIds);

  const submit = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Submit",
  )!;
  act(() => submit.click());
  expect(store.getState().order).toEqual(["beta::other"]);
  expect(onCommittedTrackIds).toHaveBeenCalledExactlyOnceWith(["beta::other"]);
  expect(onCommittedTrackIds).toHaveBeenCalledBefore(onClose);
  expect(onClose).toHaveBeenCalledOnce();
});
