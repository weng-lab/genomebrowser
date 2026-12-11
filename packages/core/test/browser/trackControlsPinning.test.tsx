// @vitest-environment jsdom

import { GenomeBrowser } from "../../src/browser/GenomeBrowser";

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
  }
  container?.remove();
  root = undefined;
  container = undefined;
});

it("disables pinned move controls and moves other tracks only within the unpinned stack", async () => {
  const module = defineTrackModule({
    type: "custom",
    configSchema: z.object({}),
    fetch: async () => null,
    settingsComponent: () => null,
    render: { full: () => null },
  });
  const tracks = ["a", "b", "c", "d"].map((id) =>
    module.create({ base: { id, title: id }, config: {} }),
  );
  const useTrackStore = createTrackStore({
    modules: [module],
    tracks,
    pinnedTrackIds: ["missing", "b", "a"],
  });
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1000 } },
    region: { chromosome: "chr1", start: 0, end: 100 },
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={useTrackStore} />,
    );
  });
  const control = (id: string, position: number) => {
    const label = position === 1 ? `Move ${id} to top` : `Move ${id} to bottom`;
    const element = container?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!element) {
      throw new Error("Control not found");
    }
    return element;
  };
  for (const id of ["a", "b"]) {
    expect(control(id, 1).disabled).toBe(true);
    expect(control(id, 2).disabled).toBe(true);
    await act(async () => {
      control(id, 2).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }
  expect(useTrackStore.getState().order).toEqual(["b", "a", "c", "d"]);
  expect(control("c", 1).disabled).toBe(true);
  expect(control("d", 1).disabled).toBe(false);
  await act(async () => {
    control("d", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(useTrackStore.getState().order).toEqual(["b", "a", "d", "c"]);
  expect(control("d", 1).disabled).toBe(true);
  await act(async () => {
    useTrackStore.getState().setPinnedTrackIds([]);
  });
  expect(control("a", 1).disabled).toBe(false);
  expect(control("b", 2).disabled).toBe(false);
});
