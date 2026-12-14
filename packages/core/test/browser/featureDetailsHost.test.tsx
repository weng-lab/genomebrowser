// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
  useFeatureDetails,
  type FeatureDetailsHost,
} from "../../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let root: Root | undefined;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
});

/** Details with state of their own, which a newly shown feature must start afresh. */
function Details({ id }: { id: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button type="button" data-testid="details" onClick={() => setExpanded(true)}>
      {id} {expanded ? "expanded" : "collapsed"}
    </button>
  );
}

async function mount(host: (trackId: string) => FeatureDetailsHost | undefined) {
  const windowOpened = vi.fn();
  function Renderer({ id }: { id: string }) {
    const details = useFeatureDetails();
    return (
      <rect
        data-testid={id}
        data-hosted={details ? "yes" : "no"}
        onClick={() => (details ? details.show(<Details id={id} />) : windowOpened(id))}
      />
    );
  }
  const module = defineTrackModule<never>()({
    type: "selectable",
    configSchema: z.object({}),
    fetch: async () => null,
    render: { full: Renderer },
  });
  const useTrackStore = createTrackStore({
    modules: [module],
    tracks: ["first", "second"].map((id) => module.create({ base: { id, title: id }, config: {} })),
  });
  const useBrowserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 1_000, end: 2_000 },
    trackWidth: 1_000,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <GenomeBrowser
        sizing="fixed"
        browserStore={useBrowserStore}
        trackStore={useTrackStore}
        featureDetails={host("first")}
      />,
    ),
  );
  return { useTrackStore, windowOpened, module };
}

async function click(target: Element | null) {
  if (!target) throw new Error("Missing click target");
  await act(async () => target.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

it("leaves details to the track's own window without a host", async () => {
  const t = await mount(() => undefined);
  const rect = container.querySelector('[data-testid="first"]');
  expect(rect?.getAttribute("data-hosted")).toBe("no");
  await click(rect);
  expect(t.windowOpened).toHaveBeenCalledExactlyOnceWith("first");
});

it("shows each selected feature afresh in its track's container, and forgets it with the track", async () => {
  const pane = document.createElement("div");
  document.body.append(pane);
  const onOpen = vi.fn();
  const t = await mount((id) => ({ onOpen, containers: new Map([[id, pane]]) }));
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");

  await click(container.querySelector('[data-testid="second"]'));
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("second");
  // The host has no container for the second track, so the first's still prompts.
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");

  await click(container.querySelector('[data-testid="first"]'));
  expect(onOpen).toHaveBeenLastCalledWith("first");
  await click(pane.querySelector('[data-testid="details"]'));
  expect(pane.textContent).toBe("first expanded");
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed");
  expect(t.windowOpened).not.toHaveBeenCalled();

  await act(async () => t.useTrackStore.getState().removeTrack("first"));
  expect(pane.textContent).toBe("");
  // A track added again with the same ID starts with no selected feature.
  await act(async () =>
    t.useTrackStore
      .getState()
      .addTrack(t.module.create({ base: { id: "first", title: "first" }, config: {} })),
  );
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");
  pane.remove();
});
