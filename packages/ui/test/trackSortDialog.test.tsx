// @vitest-environment jsdom

import {
  createTrackStore,
  defineTrackModule,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  applyTrackSort,
  getTrackSortOrder,
  TrackSortDialog,
  TrackSortForm,
  type TrackSortLevel,
  type TrackSortOption,
  type TrackSortValue,
} from "../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type SampleInfo = { sample: string; assay: string };

const signalModule = defineTrackModule({
  type: "signal",
  configSchema: z.object({ url: z.string().min(1) }),
  fetch: async () => null,
  render: { full: () => null },
});

const options: TrackSortOption[] = [
  { id: "sample", label: "Sample", value: (track) => sampleInfo.get(track.base.id)?.sample },
  { id: "assay", label: "Assay", value: (track) => sampleInfo.get(track.base.id)?.assay },
];

const sampleInfo = new Map<string, SampleInfo>([
  ["pinned-s2-atac", { sample: "s2", assay: "ATAC" }],
  ["s2-rna", { sample: "s2", assay: "RNA" }],
  ["s1-rna", { sample: "s1", assay: "RNA" }],
  ["s2-atac", { sample: "s2", assay: "ATAC" }],
  ["s1-atac", { sample: "s1", assay: "ATAC" }],
]);

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
});

describe("TrackSortDialog", () => {
  it("previews each rule and direction without moving tracks until Apply order", () => {
    const trackStore = createStore();
    const original = [...trackStore.getState().order];
    const onClose = vi.fn<() => void>();
    mount(<TrackSortDialog trackStore={trackStore} open onClose={onClose} options={options} />);

    expect(priorityLabels()).toEqual([]);
    expect(previewTitles()).toEqual(original);
    expect(applyButton().disabled).toBe(true);
    expect(pickerOptions()).toEqual(["Sample", "Assay"]);
    addOption("Sample");
    expect(previewTitles().slice(1, 5)).toEqual(["s1-rna", "s1-atac", "s2-rna", "s2-atac"]);
    addOption("Assay");
    expect(previewTitles().slice(1, 5)).toEqual(["s1-atac", "s1-rna", "s2-atac", "s2-rna"]);
    expect(priorityLabels()).toEqual(["Sample", "Assay"]);
    expect(picker().value).toBe("");
    expect(direction("Sample")).toBe("A to Z");
    setDirection("Sample", "Z to A");

    const preview = previewTitles();
    expect(preview).toEqual([
      "pinned-s2-atac",
      "s2-atac",
      "s2-rna",
      "s1-atac",
      "s1-rna",
      "genes",
      "other",
    ]);
    expect(trackStore.getState().order).toEqual(original);
    clickButton("Apply order");
    expect(trackStore.getState().order).toEqual(preview);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("removes options from the sort and offers them in the picker again", () => {
    const trackStore = createStore();
    mount(
      <TrackSortDialog
        trackStore={trackStore}
        open
        onClose={vi.fn<() => void>()}
        options={options}
      />,
    );

    addOption("Sample");
    addOption("Assay");
    expect(pickerOptions()).toEqual([]);
    removeOption("Sample");
    expect(priorityLabels()).toEqual(["Assay"]);
    expect(pickerOptions()).toEqual(["Sample"]);
    expect(previewTitles().slice(1, 5)).toEqual(["s2-atac", "s1-atac", "s2-rna", "s1-rna"]);
    clickButton("Apply order");
    // Ties on assay keep the current order.
    expect(sortableOrder(trackStore)).toEqual(["s2-atac", "s1-atac", "s2-rna", "s1-rna"]);
  });

  it("discards cancelled drafts and reopens with the last applied sort", () => {
    vi.useFakeTimers();
    const trackStore = createStore();
    mount(<DialogHost trackStore={trackStore} />);

    clickButton("Open sort");
    addOption("Assay");
    setDirection("Assay", "Z to A");
    clickButton("Apply order");
    closeTransition();
    const appliedOrder = trackStore.getState().order;

    clickButton("Open sort");
    expect(priorityLabels()).toEqual(["Assay"]);
    expect(direction("Assay")).toBe("Z to A");
    addOption("Sample");
    setDirection("Assay", "A to Z");
    expect(previewTitles()).not.toEqual(appliedOrder);
    expect(trackStore.getState().order).toBe(appliedOrder);
    clickButton("Cancel");
    closeTransition();
    expect(trackStore.getState().order).toBe(appliedOrder);

    clickButton("Open sort");
    expect(priorityLabels()).toEqual(["Assay"]);
    expect(direction("Assay")).toBe("Z to A");
    expect(previewTitles()).toEqual(appliedOrder);
  });

  it("shows the kind of value each option holds and names its directions by it", () => {
    // The pinned track isn't sorted, so its text doesn't make Replicate a mixed field. NaN is
    // no value, so it doesn't make Interesting one either.
    const values = new Map<string, Record<string, TrackSortValue>>([
      ["pinned", { replicate: "two" }],
      ["a", { replicate: 2, interesting: true, batch: 1 }],
      ["b", { replicate: 10, interesting: Number.NaN, batch: "B" }],
      ["c", {}],
    ]);
    const read =
      (field: string): TrackSortOption["value"] =>
      (track) =>
        values.get(track.base.id)?.[field];
    const typedOptions: TrackSortOption[] = [
      { id: "title", label: "Title", value: (track) => track.base.title },
      { id: "replicate", label: "Replicate", value: read("replicate") },
      { id: "interesting", label: "Interesting", value: read("interesting") },
      { id: "batch", label: "Batch", value: read("batch") },
      { id: "unused", label: "Unused", value: read("unused") },
    ];
    const trackStore = createTrackStore({
      modules: [signalModule],
      tracks: [...values.keys()].map((id) =>
        signalModule.create({ base: { id, title: id }, config: { url: id } }),
      ),
      pinnedTrackIds: ["pinned"],
    });
    mount(
      <TrackSortDialog
        trackStore={trackStore}
        open
        onClose={vi.fn<() => void>()}
        options={typedOptions}
      />,
    );

    expect(pickerValueTypes()).toEqual([
      "Text",
      "Number",
      "True or false",
      "Mixed: number and text",
      undefined,
    ]);
    for (const { label } of typedOptions) addOption(label);
    expect(priorityDescriptions()).toEqual([
      "Text · Primary sort",
      "Number · Tiebreaker",
      "True or false · Tiebreaker",
      "Mixed: number and text · Tiebreaker",
      "Tiebreaker",
    ]);
    expect(typedOptions.map(({ label }) => directionChoices(label))).toEqual([
      ["A to Z", "Z to A"],
      ["Low to high", "High to low"],
      ["False first", "True first"],
      ["Ascending", "Descending"],
      ["Ascending", "Descending"],
    ]);
  });

  it("drops applied options that are no longer offered", () => {
    vi.useFakeTimers();
    const trackStore = createStore();
    const [sample, assay] = options;
    mount(<DialogHost trackStore={trackStore} />);

    clickButton("Open sort");
    addOption("Sample");
    clickButton("Apply order");
    closeTransition();

    act(() => root!.render(<DialogHost trackStore={trackStore} options={[assay]} />));
    clickButton("Open sort");
    expect(priorityLabels()).toEqual([]);
    expect(applyButton().disabled).toBe(true);
    addOption("Assay");
    clickButton("Apply order");
    closeTransition();

    // Applying forgets the option, so it stays out when it's offered again.
    act(() => root!.render(<DialogHost trackStore={trackStore} options={[sample, assay]} />));
    clickButton("Open sort");
    expect(priorityLabels()).toEqual(["Assay"]);
  });
});

describe("TrackSortForm in a host's own panel", () => {
  it("previews live titles and keeps pinned sets, hidden children and ties in store order", () => {
    const tracks = [
      ["ruler", "Coordinates"],
      ["genes", "Genes"],
      ["b", "Beta"],
      ["a", "Alpha"],
      ["z", "Zeta"],
      ["tie", "BETA"],
    ].map(([id, title]) => signalModule.create({ base: { id, title }, config: { url: id } }));
    const trackStore = createTrackStore({
      modules: [signalModule],
      tracks,
      pinnedTrackIds: ["genes"],
      hiddenTrackIds: ["a"],
      trackSets: [
        { id: "fixed", title: "Fixed", trackIds: ["ruler", "genes"] },
        { id: "signals", title: "Signals", trackIds: ["z", "a"] },
      ],
    });
    mount(
      <TrackSortForm
        trackStore={trackStore}
        options={[{ id: "title", label: "Title", value: ({ base }) => base.title }]}
      />,
    );

    addOption("Title");
    expect(previewTitles()).toEqual(["Coordinates", "Genes", "Alpha", "Zeta", "Beta", "BETA"]);
    act(() => {
      trackStore.getState().updateTrack("b", { base: { title: "Omega" } });
    });
    expect(previewTitles()).toEqual(["Coordinates", "Genes", "Alpha", "Zeta", "BETA", "Omega"]);
    removeOption("Title");
    expect(previewTitles()).toEqual(["Coordinates", "Genes", "Omega", "Alpha", "Zeta", "BETA"]);
    expect(trackStore.getState().order).toEqual(["ruler", "genes", "b", "a", "z", "tie"]);
  });

  it("applies the order and stays, confirming it until the sort changes", () => {
    const trackStore = createStore();
    const onApplied = vi.fn<(sort: readonly unknown[]) => void>();
    mount(<TrackSortForm trackStore={trackStore} options={options} onApplied={onApplied} />);
    expect(container!.textContent).not.toContain("Cancel");

    addOption("Assay");
    clickButton("Apply order");
    expect(sortableOrder(trackStore)).toEqual(["s2-atac", "s1-atac", "s2-rna", "s1-rna"]);
    expect(onApplied).toHaveBeenLastCalledWith([{ id: "assay", direction: "ascending" }]);
    expect(container!.textContent).toContain("Order applied.");

    setDirection("Assay", "Z to A");
    expect(container!.textContent).not.toContain("Order applied.");
    clickButton("Apply order");
    expect(sortableOrder(trackStore)).toEqual(["s2-rna", "s1-rna", "s2-atac", "s1-atac"]);
  });

  it("reports each change to the sort before it is applied", () => {
    const trackStore = createStore();
    const onChange = vi.fn<(sort: readonly unknown[]) => void>();
    mount(<TrackSortForm trackStore={trackStore} options={options} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();

    addOption("Assay");
    expect(onChange).toHaveBeenLastCalledWith([{ id: "assay", direction: "ascending" }]);
    setDirection("Assay", "Z to A");
    expect(onChange).toHaveBeenLastCalledWith([{ id: "assay", direction: "descending" }]);
    removeOption("Assay");
    expect(onChange).toHaveBeenLastCalledWith([]);
    // Applying is not a change to the sort.
    addOption("Sample");
    const calls = onChange.mock.calls.length;
    clickButton("Apply order");
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("stops confirming the order once the tracks move by other means", () => {
    const trackStore = createStore();
    mount(<TrackSortForm trackStore={trackStore} options={options} />);
    addOption("Assay");
    clickButton("Apply order");
    expect(container!.textContent).toContain("Order applied.");

    // A change that keeps the order, such as a track's height, keeps the confirmation.
    act(() => {
      trackStore.getState().updateTrack("genes", { base: { height: 80 } });
    });
    expect(container!.textContent).toContain("Order applied.");

    // Moving a track, as dragging it in the browser does, means the order is no longer the sort's.
    const applied = trackStore.getState().order;
    act(() => {
      trackStore.getState().reorderTracks(applied.toReversed());
    });
    expect(container!.textContent).not.toContain("Order applied.");

    // Moving it back, as undo would, doesn't confirm an order the form no longer vouches for.
    act(() => {
      trackStore.getState().reorderTracks(applied);
    });
    expect(container!.textContent).not.toContain("Order applied.");
  });

  it("moves focus to the next row, then the picker, as Remove buttons go with their rows", () => {
    const trackStore = createStore();
    mount(<TrackSortForm trackStore={trackStore} options={options} />);
    addOption("Sample");
    addOption("Assay");
    // With every option added, the picker stays focusable.
    expect(picker().disabled).toBe(false);
    expect(document.activeElement).toBe(picker());

    removeButton("Sample").focus();
    removeOption("Sample");
    expect(document.activeElement).toBe(removeButton("Assay"));
    removeOption("Assay");
    expect(priorityLabels()).toEqual([]);
    expect(document.activeElement).toBe(picker());
  });

  it("shows why the store refused the order, and does not confirm or record it", () => {
    const trackStore = createStore();
    const onApplied = vi.fn<(sort: readonly unknown[]) => void>();
    mount(<TrackSortForm trackStore={trackStore} options={options} onApplied={onApplied} />);
    addOption("Assay");
    // The store refuses, as `reorderTracks` does for an order it can't apply.
    act(() => {
      trackStore.setState({
        reorderTracks: () => ({
          ok: false,
          code: "INVALID_TRACK_ORDER",
          error: "Track set members must remain together.",
        }),
      });
    });
    clickButton("Apply order");
    expect(container!.textContent).not.toContain("Order applied.");
    expect(container!.querySelector('[role="alert"]')?.textContent).toContain(
      "Track set members must remain together.",
    );
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("drops a level from the sort once its option stops being offered", () => {
    const trackStore = createStore();
    const form = (offered: TrackSortOption[]) => (
      <TrackSortForm trackStore={trackStore} options={offered} />
    );
    mount(form(options));
    addOption("Sample");
    addOption("Assay");
    expect(priorityLabels()).toEqual(["Sample", "Assay"]);

    // Assay stops being offered, such as when its tracks are removed, then comes back.
    act(() => root!.render(form([options[0]])));
    expect(priorityLabels()).toEqual(["Sample"]);
    act(() => root!.render(form(options)));
    expect(priorityLabels()).toEqual(["Sample"]);
  });

  it("lets a host keep the sort, show its order and apply it", () => {
    const trackStore = createStore();
    const original = [...trackStore.getState().order];
    mount(<SortHost trackStore={trackStore} />);
    expect(document.body.querySelector('[aria-label="Track order preview"]')).toBeNull();
    expect(container!.textContent).not.toContain("Apply order");

    addOption("Sample");
    addOption("Assay");
    setDirection("Sample", "Z to A");
    expect(priorityLabels()).toEqual(["Sample", "Assay"]);
    expect(hostOrder()).toEqual([
      "pinned-s2-atac",
      "s2-atac",
      "s2-rna",
      "s1-atac",
      "s1-rna",
      "genes",
      "other",
    ]);
    // Showing the order leaves the store as it was.
    expect(trackStore.getState().order).toEqual(original);

    clickButton("Host apply");
    expect(trackStore.getState().order).toEqual(hostOrder());

    // The host clears the sort; the form follows.
    clickButton("Host clear");
    expect(priorityLabels()).toEqual([]);
    expect(pickerOptions()).toEqual(["Sample", "Assay"]);
  });

  it("stops confirming an applied order once the host changes the sort", () => {
    const trackStore = createStore();
    function Host() {
      const [sort, setSort] = useState<readonly TrackSortLevel[]>([]);
      return (
        <>
          <TrackSortForm trackStore={trackStore} options={options} sort={sort} onChange={setSort} />
          <button onClick={() => setSort([])}>Host clear</button>
        </>
      );
    }
    mount(<Host />);
    addOption("Assay");
    clickButton("Apply order");
    expect(container!.textContent).toContain("Order applied.");

    clickButton("Host clear");
    expect(priorityLabels()).toEqual([]);
    expect(container!.textContent).not.toContain("Order applied.");
  });

  it("confirms an applied order by its levels, not by the host's array", () => {
    const trackStore = createStore();
    // A host that copies the sort on each render and keeps the levels it applied.
    function Host() {
      const [sort, setSort] = useState<readonly TrackSortLevel[]>([]);
      return (
        <TrackSortForm
          trackStore={trackStore}
          options={options}
          sort={[...sort]}
          onChange={setSort}
          onApplied={setSort}
        />
      );
    }
    mount(<Host />);
    addOption("Assay");
    clickButton("Apply order");
    expect(container!.textContent).toContain("Order applied.");
  });

  it("stops confirming an applied order once its options stop being offered", () => {
    const trackStore = createStore();
    const sort: TrackSortLevel[] = [{ id: "assay", direction: "ascending" }];
    const form = (offered: TrackSortOption[]) => (
      <TrackSortForm trackStore={trackStore} options={offered} sort={sort} />
    );
    mount(form(options));
    clickButton("Apply order");
    expect(container!.textContent).toContain("Order applied.");

    act(() => root!.render(form([options[0]])));
    expect(priorityLabels()).toEqual([]);
    expect(container!.textContent).not.toContain("Order applied.");
  });

  it("follows track changes in the kinds of value each option holds", () => {
    const values = new Map<string, TrackSortValue>([
      ["pinned", "two"],
      ["a", 2],
      ["b", 10],
    ]);
    const replicate: TrackSortOption = {
      id: "replicate",
      label: "Replicate",
      value: (track) => values.get(track.base.id),
    };
    const trackStore = createTrackStore({
      modules: [signalModule],
      tracks: [...values.keys()].map((id) =>
        signalModule.create({ base: { id, title: id }, config: { url: id } }),
      ),
      pinnedTrackIds: ["pinned"],
    });
    mount(<TrackSortForm trackStore={trackStore} options={[replicate]} />);
    expect(pickerValueTypes()).toEqual(["Number"]);

    // Unpinned, its text joins the sort.
    act(() => {
      trackStore.getState().setPinnedTrackIds([]);
    });
    expect(pickerValueTypes()).toEqual(["Mixed: number and text"]);
  });
});

function DialogHost({
  trackStore,
  options: hostOptions = options,
}: {
  trackStore: TrackStoreInstance;
  options?: TrackSortOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open sort</button>
      <TrackSortDialog
        trackStore={trackStore}
        open={open}
        onClose={() => setOpen(false)}
        options={hostOptions}
      />
    </>
  );
}

/** A host that keeps the sort, lists the order it would give, and applies it itself. */
function SortHost({ trackStore }: { trackStore: TrackStoreInstance }) {
  const [sort, setSort] = useState<readonly TrackSortLevel[]>([]);
  const rules = sort.map(({ id, direction }) => ({
    option: options.find((option) => option.id === id)!,
    direction,
  }));
  return (
    <>
      <TrackSortForm
        trackStore={trackStore}
        options={options}
        sort={sort}
        onChange={setSort}
        preview={false}
        applyButton={false}
      />
      <ol aria-label="Host order">
        {getTrackSortOrder(trackStore.getState(), rules).map((id) => (
          <li key={id}>{id}</li>
        ))}
      </ol>
      <button onClick={() => applyTrackSort(trackStore, rules)}>Host apply</button>
      <button onClick={() => setSort([])}>Host clear</button>
    </>
  );
}

function hostOrder() {
  const items = document.body.querySelectorAll('[aria-label="Host order"] li');
  return Array.from(items, (item) => item.textContent);
}

function createStore() {
  const ids = ["pinned-s2-atac", "genes", "s2-rna", "s1-rna", "s2-atac", "other", "s1-atac"];
  return createTrackStore({
    modules: [signalModule],
    tracks: ids.map((id) => signalModule.create({ base: { id, title: id }, config: { url: id } })),
    pinnedTrackIds: ["pinned-s2-atac"],
  });
}

function sortableOrder(trackStore: TrackStoreInstance) {
  return trackStore.getState().order.filter((id) => sampleInfo.has(id) && !id.startsWith("pinned"));
}

function mount(ui: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(ui));
}

function closeTransition() {
  act(() => {
    vi.runAllTimers();
  });
}

function clickButton(label: string) {
  const button = Array.from(document.body.querySelectorAll<HTMLElement>('button, [role="button"]'))
    .filter((element) => element.textContent === label)
    .at(-1);
  expect(button).toBeDefined();
  act(() => button!.click());
}

function removeButton(label: string) {
  const button = document.body.querySelector<HTMLElement>(`[aria-label="Remove ${label}"]`);
  expect(button).not.toBeNull();
  return button!;
}

function removeOption(label: string) {
  const button = removeButton(label);
  act(() => button.click());
}

function picker() {
  const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]');
  expect(input).not.toBeNull();
  return input!;
}

function openPicker() {
  const input = picker();
  act(() => input.focus());
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  return Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'));
}

/** Each option shows its label, then the kind of value it holds, if any. */
const optionLabel = (option: HTMLElement) => option.children[0]?.textContent;

function pickerOptions() {
  return picker().readOnly ? [] : openPicker().map(optionLabel);
}

function pickerValueTypes() {
  return openPicker().map((option) => option.children[1]?.textContent);
}

function addOption(label: string) {
  const option = openPicker().find((candidate) => optionLabel(candidate) === label);
  expect(option).toBeDefined();
  act(() => option!.click());
}

function directionGroup(label: string) {
  const group = document.body.querySelector(`[aria-label="${label} sort direction"]`);
  expect(group).not.toBeNull();
  return group!;
}

function direction(label: string) {
  return directionGroup(label).querySelector('[aria-pressed="true"]')?.textContent;
}

function directionChoices(label: string) {
  return Array.from(directionGroup(label).querySelectorAll("button")).map(
    (button) => button.textContent,
  );
}

function setDirection(label: string, text: string) {
  const button = Array.from(directionGroup(label).querySelectorAll<HTMLElement>("button")).find(
    (candidate) => candidate.textContent === text,
  );
  expect(button).toBeDefined();
  act(() => button!.click());
}

function applyButton() {
  const button = Array.from(document.body.querySelectorAll<HTMLButtonElement>("button")).find(
    (candidate) => candidate.textContent === "Apply order",
  );
  expect(button).toBeDefined();
  return button!;
}

function priorityText(part: "primary" | "secondary") {
  const list = document.body.querySelector('[aria-label="Sort priority"]');
  return Array.from(list?.querySelectorAll("li") ?? []).map(
    (item) => item.querySelector(`.MuiListItemText-${part}`)?.textContent,
  );
}

function priorityLabels() {
  return priorityText("primary");
}

function previewTitles() {
  const items = document.body.querySelectorAll('[aria-label="Track order preview"] li span');
  return Array.from(items, (item) => item.textContent);
}

function priorityDescriptions() {
  return priorityText("secondary");
}
