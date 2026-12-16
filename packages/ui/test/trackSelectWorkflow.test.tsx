// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { createTrackStore, defineTrackModule } from "@weng-lab/genomebrowser";
import type { TrackCollection, TrackInteraction } from "@weng-lab/genomebrowser";
import { TrackSelect, withValueMarkers } from "../src/lib";
import type {
  TrackSelectProps,
  TrackSelectInteraction,
  TrackSelectInteractionResolver,
} from "../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const signal = defineTrackModule<{ id: string }>()({
  type: "signal",
  configSchema: z.object({ url: z.string().min(1) }),
  fetch: async () => null,
  render: { full: () => null },
});

function entry(id: string, group: string) {
  return { base: { id, title: id }, type: "signal", config: { url: id }, metadata: { group } };
}

const alpha = {
  version: 1,
  assembly: "hg38",
  id: "alpha",
  label: "Alpha",
  grouping: ["group"],
  tracks: [entry("one", "First"), entry("two", "Second"), entry("three", "First")],
} satisfies TrackCollection;
const beta = {
  version: 1,
  assembly: "hg38",
  id: "beta",
  label: "Beta",
  tracks: [entry("four", "Second")],
} satisfies TrackCollection;

function track(id: string) {
  return signal.create({ base: { id, title: id }, config: { url: id } });
}

function createStore(...ids: string[]) {
  return createTrackStore({ modules: [signal], tracks: ids.map(track) });
}

async function mountPicker(
  store: ReturnType<typeof createStore>,
  options: Partial<TrackSelectProps> = {},
) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const onCommittedTrackIds = vi.fn<NonNullable<TrackSelectProps["onCommittedTrackIds"]>>();
  const onClose = vi.fn<TrackSelectProps["onClose"]>();
  let props: TrackSelectProps = {
    open: true,
    trackCollections: [alpha, beta],
    useTrackStore: store,
    onClose,
    onCommittedTrackIds,
    ...options,
  };
  async function rerender(changes: Partial<TrackSelectProps>, key?: string) {
    props = { ...props, ...changes };
    await act(async () => root.render(<TrackSelect key={key} {...props} />));
  }
  await rerender({});
  return { onCommittedTrackIds, onClose, rerender };
}

async function click(name: string | RegExp, scope: ParentNode = document) {
  const button = Array.from(scope.querySelectorAll("button")).find((button) => {
    const text = button.textContent?.trim() ?? "";
    return typeof name === "string" ? text === name : name.test(text);
  });
  if (!button) {
    throw new Error(`No button named ${name}`);
  }
  await act(async () => button.click());
}

function checkbox(label: string) {
  const row = Array.from(document.querySelectorAll('[role="row"]')).find((row) =>
    row.textContent?.includes(label),
  );
  const input = row?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) {
    throw new Error(`No checkbox in row ${label}`);
  }
  return input;
}

async function confirm(action: "Reset" | "Clear") {
  await click(action);
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  expect(dialogs.length).toBeGreaterThan(1);
  await click(action, dialogs.at(-1));
}

describe("TrackSelect draft", () => {
  it("commits grouped rows in display order, keeping prior selections and unmanaged tracks", async () => {
    const store = createStore("outside", "beta::four");
    const { onCommittedTrackIds, onClose } = await mountPicker(store);
    await click(/^Alpha/);
    await act(async () => checkbox("First").click());
    await act(async () => checkbox("Second").click());
    expect(checkbox("First").checked).toBe(true);
    expect(store.getState().order).toEqual(["outside", "beta::four"]);
    expect(onCommittedTrackIds).not.toHaveBeenCalled();

    const ids = ["beta::four", "alpha::one", "alpha::three", "alpha::two"];
    let orderAtCommit: string[] | undefined;
    onCommittedTrackIds.mockImplementation(() => {
      orderAtCommit = [...store.getState().order];
    });
    await click("Submit");
    expect(orderAtCommit).toEqual(["outside", ...ids]);
    expect(onCommittedTrackIds).toHaveBeenCalledExactlyOnceWith(ids);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("discards edits on Cancel and opens with the saved selection without resolving draft interactions", async () => {
    const store = createStore("alpha::two");
    const resolveTrackInteraction = vi.fn<TrackSelectInteractionResolver>();
    const { onCommittedTrackIds, onClose, rerender } = await mountPicker(store, {
      resolveTrackInteraction,
    });
    await click(/^Alpha/);
    await act(async () => checkbox("First").click());
    expect(checkbox("First").checked).toBe(true);
    await click("Cancel");
    expect(onClose).toHaveBeenCalledOnce();
    expect(onCommittedTrackIds).not.toHaveBeenCalled();
    expect(resolveTrackInteraction).not.toHaveBeenCalled();
    expect(store.getState().order).toEqual(["alpha::two"]);

    await rerender({ open: false });
    await rerender({ open: true });
    await click(/^Alpha/);
    expect(checkbox("First").checked).toBe(false);
    expect(checkbox("Second").checked).toBe(true);
  });

  it("clears one collection in its grid and all selections on the collections screen", async () => {
    const store = createStore("alpha::two", "beta::four", "outside");
    const { onCommittedTrackIds } = await mountPicker(store);
    await click(/^Alpha/);
    await confirm("Clear");
    expect(checkbox("Second").checked).toBe(false);
    await click("Back to Collections");
    expect(document.querySelector('[role="tree"]')?.textContent).toBe("Beta");
    await confirm("Clear");
    expect(document.body.textContent).toContain("No selected tracks");
    expect(store.getState().order).toEqual(["alpha::two", "beta::four", "outside"]);
    await click("Submit");
    expect(store.getState().order).toEqual(["outside"]);
    expect(onCommittedTrackIds).toHaveBeenCalledExactlyOnceWith([]);
  });

  it("uses the latest defaults for Reset without overriding the explicit initial selection", async () => {
    const store = createStore("outside", "alpha::one");
    const { rerender, onCommittedTrackIds } = await mountPicker(store, {
      initialTrackIds: ["alpha::two"],
      defaultTrackIds: ["alpha::one"],
    });
    const defaults = ["beta::four", "alpha::three"];
    await rerender({ defaultTrackIds: defaults });
    await confirm("Reset");
    expect(store.getState().order).toEqual(["outside", "alpha::two"]);
    expect(onCommittedTrackIds).not.toHaveBeenCalled();
    await click("Submit");
    expect(store.getState().order).toEqual(["outside", ...defaults]);
  });

  it("resets to an empty selection when the host has no defaults", async () => {
    const store = createStore("outside", "beta::four");
    await mountPicker(store);
    await confirm("Reset");
    await click("Submit");
    expect(store.getState().order).toEqual(["outside"]);
  });

  it("rejects an entire group that would exceed the track limit", async () => {
    const store = createStore("beta::four");
    await mountPicker(store, { maxTracks: 2 });
    await click(/^Alpha/);
    await act(async () => checkbox("First").click());
    expect(document.body.textContent).toContain("Track limit reached");
    expect(checkbox("First").checked).toBe(false);
    await click("OK");
    await click("Submit");
    expect(store.getState().order).toEqual(["beta::four"]);
  });

  it("applies host column labels and markers to formatted values, leaving unmatched text readable", async () => {
    const catalog = {
      ...beta,
      tracks: [
        entry("one", "atac"),
        entry("two", "rna"),
        entry("three", "other"),
        entry("four", "count"),
      ],
    };
    await mountPicker(createStore(), {
      trackCollections: [catalog],
      columnOverrides: {
        beta: {
          group: {
            headerName: "Assay",
            width: 160,
            valueFormatter: (value: string) => {
              if (value === "count") {
                return 42n;
              }
              return value === "other" ? undefined : value.toUpperCase();
            },
            ...withValueMarkers({ ATAC: "#02c7b9", RNA: { color: "#00aa00" }, "42": "#123456" }),
          },
        },
      },
    });
    const headers = Array.from(
      document.querySelectorAll('[role="columnheader"]'),
      (el) => el.textContent,
    );
    expect(headers).toContain("Assay");
    function markerColor(text: string) {
      const cell = Array.from(document.querySelectorAll('[role="gridcell"]')).find(
        (el) => el.textContent === text,
      );
      if (!cell) {
        throw new Error(`No cell for ${text}`);
      }
      const marker = cell.querySelector('[aria-hidden="true"]');
      return marker && getComputedStyle(marker).backgroundColor;
    }
    expect(markerColor("ATAC")).toBe("rgb(2, 199, 185)");
    expect(markerColor("RNA")).toBe("rgb(0, 170, 0)");
    expect(markerColor("42")).toBe("rgb(18, 52, 86)");
    expect(markerColor("other")).toBeNull();
  });

  it("drops stale grouping and still lets the user select a minimal track after the catalog changes", async () => {
    const store = createStore();
    const { rerender } = await mountPicker(store, {
      trackCollections: [{ ...alpha, grouping: [] }],
    });
    const grouping = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      grouping.focus();
      grouping.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    const option = document.querySelector<HTMLElement>('[role="option"]')!;
    expect(option.textContent).toBe("group");
    await act(async () => option.click());
    expect(checkbox("First").checked).toBe(false);
    const minimal = {
      version: 1,
      assembly: "lab/custom-v1",
      id: "alpha",
      tracks: alpha.tracks.map(({ base, type, config }) => ({ base, type, config })),
    };
    await rerender({ trackCollections: [minimal] });
    expect(document.body.textContent).toContain("alpha · lab/custom-v1");
    await act(async () => checkbox("one").click());
    await click("Submit");
    expect(store.getState().order).toEqual(["alpha::one"]);
    expect(minimal.tracks[0].base.id).toBe("one");
    expect(minimal).not.toHaveProperty("grouping");
  });
});

describe("TrackSelect submission", () => {
  it("removes a group from the selected tree without reordering the remaining tracks", async () => {
    const store = createStore("alpha::two", "alpha::one", "beta::four", "alpha::three");
    await mountPicker(store);
    const alphaLabel = Array.from(
      document.querySelectorAll<HTMLElement>('[role="treeitem"] *'),
    ).find((element) => !element.children.length && element.textContent === "Alpha");
    await act(async () => alphaLabel!.click());
    const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove First"]');
    await act(async () => remove!.click());
    await click("Submit");
    expect(store.getState().order).toEqual(["alpha::two", "beta::four"]);
  });

  it.each(["store", "resolver"])(
    "keeps a rejected %s update visible without committing",
    async (failure) => {
      const store = createStore("outside", "beta::four");
      const error = "Selection rejected";
      if (failure === "store") {
        store.setState({ setTracks: () => ({ ok: false, code: "INVALID_TRACK", error }) });
      }
      const { onClose, onCommittedTrackIds } = await mountPicker(store, {
        resolveTrackInteraction: () => {
          if (failure === "resolver") {
            throw new Error(error);
          }
          return undefined;
        },
      });
      await click("Submit");
      expect(document.querySelector('[role="alert"]')?.textContent).toContain(error);
      expect(store.getState().getTrack("beta::four")?.source).toBe("user");
      expect(onCommittedTrackIds).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it("forwards the latest track and the owning collection to interactions without resolving again", async () => {
    const store = createStore("outside");
    const onClick = vi.fn<NonNullable<TrackSelectInteraction<{ id: string }>["onClick"]>>();
    const resolveTrackInteraction = vi.fn<TrackSelectInteractionResolver>(() => ({ onClick }));
    await mountPicker(store, { resolveTrackInteraction });
    await click(/^Beta/);
    await act(async () => checkbox("four").click());
    await click("Submit");
    expect(resolveTrackInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        collectionId: "beta",
        qualifiedTrackId: "beta::four",
        track: beta.tracks[0],
      }),
    );
    await act(async () => {
      store
        .getState()
        .updateTrack("beta::four", { config: { url: "edited" }, base: { color: "#abcdef" } });
    });
    const { type, base, config, interaction, metadata } = store.getState().getTrack("beta::four")!;
    const callbacks = interaction as TrackInteraction<{ id: string }, unknown>;
    callbacks.onClick?.({ id: "peak" }, { type, base, config, metadata: metadata ?? {} });
    expect(onClick).toHaveBeenCalledWith(
      { id: "peak" },
      expect.objectContaining({
        config: { url: "edited" },
        base: expect.objectContaining({ color: "#abcdef" }),
      }),
      { collectionId: "beta", authoredTrackId: "four", metadata: { group: "Second" } },
    );
    expect(resolveTrackInteraction).toHaveBeenCalledOnce();
  });
});

describe("TrackSelect initialization", () => {
  it.each([
    { initialTrackIds: undefined, defaultTrackIds: undefined, expected: ["outside", "alpha::one"] },
    { initialTrackIds: [], defaultTrackIds: ["alpha::two"], expected: ["outside"] },
    { initialTrackIds: undefined, defaultTrackIds: [], expected: ["outside"] },
    {
      initialTrackIds: undefined,
      defaultTrackIds: ["beta::four", "alpha::two"],
      expected: ["outside", "beta::four", "alpha::two"],
    },
  ])(
    "uses initial $initialTrackIds and defaults $defaultTrackIds",
    async ({ initialTrackIds, defaultTrackIds, expected }) => {
      const store = createStore("outside", "alpha::one");
      const { onCommittedTrackIds } = await mountPicker(store, {
        open: false,
        initialTrackIds,
        defaultTrackIds,
      });
      expect(store.getState().order).toEqual(expected);
      expect(onCommittedTrackIds).not.toHaveBeenCalled();
    },
  );

  it("retains edited values and interactions on reused tracks and takes metadata from new entries", async () => {
    const store = createStore("outside");
    const onHover = () => undefined;
    const existing = signal.create(
      {
        base: { id: "alpha::one", title: "Edited" },
        config: { url: "custom" },
        metadata: { group: "Edited" },
      },
      { onHover },
    );
    store.getState().addTrack(existing);
    const { rerender } = await mountPicker(store, {
      open: false,
      defaultTrackIds: ["beta::four", "alpha::one"],
    });
    expect(store.getState().getTrack("beta::four")).toMatchObject({
      source: "host",
      metadata: { group: "Second" },
    });
    expect(store.getState().getTrack("alpha::one")).toMatchObject({
      source: "host",
      base: { title: "Edited" },
      config: { url: "custom" },
      metadata: { group: "Edited" },
      interaction: { onHover },
    });

    const replacement = vi.fn<TrackSelectInteractionResolver>(({ collectionId }) =>
      collectionId === "alpha" ? { onClick: () => undefined } : undefined,
    );
    await rerender({
      defaultTrackIds: ["alpha::one", "beta::four"],
      resolveTrackInteraction: replacement,
    });
    expect(replacement).toHaveBeenCalledTimes(2);
    expect(store.getState().getTrack("alpha::one")?.interaction).toEqual({
      onClick: expect.any(Function),
    });
    expect(store.getState().getTrack("beta::four")?.interaction).toBeUndefined();
    await rerender({ defaultTrackIds: ["alpha::one"], resolveTrackInteraction: () => undefined });
    expect(store.getState().getTrack("alpha::one")?.interaction).toBeUndefined();
  });

  it("leaves later edits intact across equivalent inputs and reapplies changed or restored defaults", async () => {
    const store = createStore("outside");
    const { rerender } = await mountPicker(store, { open: false, defaultTrackIds: ["alpha::one"] });
    await act(async () => {
      store.getState().removeTrack("alpha::one");
    });
    await rerender({
      trackCollections: [alpha, beta],
      defaultTrackIds: ["alpha::one"],
      resolveTrackInteraction: () => ({}),
    });
    expect(store.getState().order).toEqual(["outside"]);
    await rerender({ defaultTrackIds: ["alpha::two"] });
    expect(store.getState().order).toEqual(["outside", "alpha::two"]);

    await rerender({ defaultTrackIds: undefined });
    await act(async () => {
      store.getState().removeTrack("alpha::two");
    });
    await rerender({ defaultTrackIds: ["alpha::two"] });
    expect(store.getState().order).toEqual(["outside", "alpha::two"]);
  });

  it("initializes a replacement store and reapplies defaults on remount", async () => {
    const first = createStore("first");
    const second = createStore("second");
    const { rerender } = await mountPicker(first, { open: false, defaultTrackIds: ["alpha::one"] });
    await rerender({ useTrackStore: second });
    expect(first.getState().order).toEqual(["first", "alpha::one"]);
    expect(second.getState().order).toEqual(["second", "alpha::one"]);
    await act(async () => {
      second.getState().removeTrack("alpha::one");
    });
    await rerender({}, "remounted");
    expect(second.getState().order).toEqual(["second", "alpha::one"]);
  });

  it.each([
    {
      options: { defaultTrackIds: ["alpha::one", "alpha::one"] },
      error: /Duplicate track selection/,
    },
    { options: { initialTrackIds: ["missing"] }, error: /Unknown track selection/ },
    {
      options: { initialTrackIds: [], defaultTrackIds: ["missing"] },
      error: /Unknown track selection/,
    },
    {
      options: { initialTrackIds: ["alpha::one", "beta::four"], maxTracks: 1 },
      error: /exceeds the maximum/,
    },
    { options: { trackCollections: [alpha, alpha] }, error: /Duplicate track collection/ },
    {
      options: {
        trackCollections: [
          { ...alpha, tracks: [entry("overlap::one", "First")] },
          { ...alpha, id: "alpha::overlap" },
        ],
      },
      error: /Duplicate collection track/,
    },
  ])(
    "rejects invalid host input matching $error before changing the store",
    async ({ options, error }) => {
      const store = createStore("outside");
      await expect(mountPicker(store, { open: false, ...options })).rejects.toThrow(error);
      expect(store.getState().order).toEqual(["outside"]);
    },
  );

  it.each([
    [null, /interaction must be an object/],
    [{ onClick: "invalid" }, /onClick must be a function/],
    [{ onDoubleClick: () => undefined }, /unknown callback/],
  ] as const)("rejects invalid interaction %j", async (interaction, error) => {
    const store = createStore("outside");
    await expect(
      mountPicker(store, {
        open: false,
        initialTrackIds: ["alpha::one"],
        resolveTrackInteraction: () => interaction as never,
      }),
    ).rejects.toThrow(error);
    expect(store.getState().order).toEqual(["outside"]);
  });
});
