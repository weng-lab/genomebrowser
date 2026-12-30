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
  fetchOnChange,
  useFeatureDetails,
  type FeatureDetailsHost,
  type TrackRuntimeContext,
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

/**
 * Details with state of their own, which a newly shown feature must start afresh, and the
 * track's live context.
 */
function Details({ item, context }: { item: string; context: TrackRuntimeContext<Config> }) {
  const [expanded, setExpanded] = useState(false);
  // As a details component fails on a record it does not expect.
  if (context.base.title === "broken") throw new Error("Unexpected record");
  return (
    <button type="button" data-testid="details" onClick={() => setExpanded(true)}>
      {item} {expanded ? "expanded" : "collapsed"} in {context.base.title}
    </button>
  );
}

const configSchema = z.object({ url: fetchOnChange(z.string()), color: z.string() });
type Config = z.output<typeof configSchema>;

async function mount(
  host: (trackId: string) => FeatureDetailsHost | undefined,
  {
    withDetails = true,
    changeOnClick,
  }: {
    withDetails?: boolean;
    /** Changes the clicked track before it shows the feature, as the track's data moves on. */
    changeOnClick?: { config: Partial<Config> };
  } = {},
) {
  const windowOpened = vi.fn();
  function Renderer({ id }: { id: string }) {
    const details = useFeatureDetails<string>();
    return (
      <rect
        data-testid={id}
        data-hosted={details ? "yes" : "no"}
        onClick={() => {
          if (changeOnClick) useTrackStore.getState().updateTrack(id, changeOnClick);
          if (details) details.show(id);
          else windowOpened(id);
        }}
      />
    );
  }
  const module = defineTrackModule<never, string>()({
    type: "selectable",
    configSchema,
    fetch: async () => null,
    render: { full: Renderer },
    ...(withDetails ? { detailsComponent: Details } : {}),
  });
  // Another type, with details of its own, for a track replaced under the same ID.
  const otherModule = defineTrackModule<never, string>()({
    type: "other",
    configSchema,
    fetch: async () => null,
    render: { full: Renderer },
    detailsComponent: ({ item }: { item: string }) => <span>other {item}</span>,
  });
  const create = (id: string) =>
    module.create({ base: { id, title: id }, config: { url: "a", color: "red" } });
  const createOther = (id: string) =>
    otherModule.create({ base: { id, title: id }, config: { url: "a", color: "red" } });
  const useTrackStore = createTrackStore({
    modules: [module, otherModule],
    tracks: ["first", "second"].map(create),
  });
  const useBrowserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 1_000, end: 2_000 },
    trackWidth: 1_000,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const featureDetails = host("first");
  /** Renders the browser with `trackStore`, as a host that swaps the browser's tracks does. */
  const renderWith = (trackStore: typeof useTrackStore) =>
    act(async () =>
      root?.render(
        <GenomeBrowser
          sizing="fixed"
          browserStore={useBrowserStore}
          trackStore={trackStore}
          featureDetails={featureDetails}
        />,
      ),
    );
  await renderWith(useTrackStore);
  return { useTrackStore, windowOpened, create, createOther, renderWith, module, otherModule };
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

it("leaves details to the track when its module has no detailsComponent", async () => {
  const pane = document.createElement("div");
  const t = await mount((id) => ({ onOpen: vi.fn(), containers: new Map([[id, pane]]) }), {
    withDetails: false,
  });
  await click(container.querySelector('[data-testid="first"]'));
  expect(t.windowOpened).toHaveBeenCalledExactlyOnceWith("first");
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");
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
  expect(pane.textContent).toBe("first expanded in first");
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in first");
  expect(t.windowOpened).not.toHaveBeenCalled();

  await act(async () => t.useTrackStore.getState().removeTrack("first"));
  expect(pane.textContent).toBe("");
  // A track added again with the same ID starts with no selected feature.
  await act(async () => t.useTrackStore.getState().addTrack(t.create("first")));
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");
  pane.remove();
});

it("follows edits to the track, and drops the feature for good once its data changes", async () => {
  const pane = document.createElement("div");
  const t = await mount((id) => ({ onOpen: vi.fn(), containers: new Map([[id, pane]]) }));
  await click(container.querySelector('[data-testid="first"]'));
  const update = (patch: object) =>
    act(async () => t.useTrackStore.getState().updateTrack("first", patch));

  await update({ base: { title: "Renamed" }, config: { color: "blue" } });
  expect(pane.textContent).toBe("first collapsed in Renamed");

  const stale = "The track's data changed. Select a feature in this track to see its details.";
  await update({ config: { url: "b" } });
  expect(pane.textContent).toBe(stale);
  await update({ config: { url: "a" } });
  expect(pane.textContent).toBe(stale);

  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in Renamed");
});

it("drops the feature once its track is replaced by one of another type under the same ID", async () => {
  const pane = document.createElement("div");
  const t = await mount((id) => ({ onOpen: vi.fn(), containers: new Map([[id, pane]]) }));
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in first");

  // In one update, as restoring a snapshot does, with the same fetch signature.
  await act(async () =>
    t.useTrackStore.getState().setTracks([t.createOther("first"), t.create("second")]),
  );
  expect(pane.textContent).toBe(
    "The track's data changed. Select a feature in this track to see its details.",
  );
});

it("does not show a feature from data the track has replaced since it was drawn", async () => {
  const pane = document.createElement("div");
  const onOpen = vi.fn();
  await mount((id) => ({ onOpen, containers: new Map([[id, pane]]) }), {
    changeOnClick: { config: { url: "b" } },
  });
  await click(container.querySelector('[data-testid="first"]'));
  expect(onOpen).not.toHaveBeenCalled();
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");

  // Once drawn from the new data, its features show.
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in first");
});

it("drops every feature when the browser gets another track store, even of another type", async () => {
  const pane = document.createElement("div");
  const t = await mount((id) => ({ onOpen: vi.fn(), containers: new Map([[id, pane]]) }));
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in first");

  // The same ID in a new store, whose details would not render the old store's feature.
  const otherDetails = vi.spyOn(t.otherModule, "detailsComponent");
  await t.renderWith(
    createTrackStore({
      modules: [t.module, t.otherModule],
      tracks: [t.createOther("first"), t.create("second")],
    }),
  );
  expect(otherDetails).not.toHaveBeenCalled();
  expect(pane.textContent).toBe("Select a feature in this track to see its details.");
});

it("keeps a details component's failure to its own container until another feature shows", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const pane = document.createElement("div");
  const t = await mount((id) => ({ onOpen: vi.fn(), containers: new Map([[id, pane]]) }));
  await click(container.querySelector('[data-testid="first"]'));
  const update = (title: string) =>
    act(async () => t.useTrackStore.getState().updateTrack("first", { base: { title } }));

  await update("broken");
  expect(pane.textContent).toBe("Details unavailable. Select another feature in this track.");
  expect(container.querySelector('[data-testid="second"]')).not.toBeNull();
  expect(error).toHaveBeenCalledWith(
    "[genomebrowser] Feature details render error",
    expect.objectContaining({ track: { id: "first", type: "selectable" } }),
  );

  await update("fixed");
  expect(pane.textContent).toBe("Details unavailable. Select another feature in this track.");
  await click(container.querySelector('[data-testid="first"]'));
  expect(pane.textContent).toBe("first collapsed in fixed");
  error.mockRestore();
});
