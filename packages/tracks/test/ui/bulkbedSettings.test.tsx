// @vitest-environment jsdom

import {
  createTrackStore,
  type TrackInstance,
  type TrackMutationResult,
  type TrackStoreInstance,
  type TrackUpdate,
} from "@weng-lab/genomebrowser";
import {
  bulkBedModule,
  type BulkBedConfig,
  type BulkBedRect,
} from "@weng-lab/genomebrowser-tracks/bulkbed";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";

const BulkBedSettings = bulkBedModule.settingsComponent!;

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const initialConfig: BulkBedConfig = {
  gap: 4,
  rowHeight: 12,
  datasets: [
    { name: "Dataset A", url: "DATASET_A_URL" },
    { name: "Dataset B", url: "DATASET_B_URL" },
  ],
};

const bed9 = singleRecordBigBed(["a", "0", "+", "0", "0", "0"]);
const updatedUrl = "https://example.test/updated.bb";

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("BulkBed settings", () => {
  it("disables every dataset URL for a host source", () => {
    renderControlledSettings({ ...createBulkBedTrack(initialConfig), source: "host" }, () => ({
      ok: true,
    }));

    for (const row of datasetRows()) {
      expect(rowInput(row, "URL").disabled).toBe(true);
      expect(rowInput(row, "Name").disabled).toBe(false);
    }
    expect(gapInput().disabled).toBe(false);
  });

  it("updates gap and dataset fields without losing unaffected draft values", async () => {
    serveRanges(() => bed9);
    const { updateTrack } = renderSettings();

    updateInput(gapInput(), "6.5");
    updateInput(rowInput(datasetRows()[1], "Name"), "Dataset B updated");
    await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledTimes(2));
    await enterUrl(datasetRows()[0], updatedUrl);
    await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledTimes(3));

    expect(updateTrack.mock.calls).toEqual([
      [{ config: { gap: 6.5 } }],
      [
        {
          config: {
            datasets: [
              { name: "Dataset A", url: "DATASET_A_URL" },
              { name: "Dataset B updated", url: "DATASET_B_URL" },
            ],
          },
        },
      ],
      [
        {
          config: {
            datasets: [
              { name: "Dataset A", url: updatedUrl },
              { name: "Dataset B updated", url: "DATASET_B_URL" },
            ],
          },
        },
      ],
    ]);
  });

  it("does not replay accepted edits after restoring an earlier datasets reference", async () => {
    serveRanges(() => bed9);
    const baselineTrack = createBulkBedTrack(initialConfig);
    const advancedTrack = {
      ...baselineTrack,
      config: {
        ...baselineTrack.config,
        datasets: baselineTrack.config.datasets.map((dataset) => ({
          ...dataset,
          name: `${dataset.name} externally updated`,
        })),
      },
    };
    const updateTrack = vi.fn<
      (update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult
    >(() => ({ ok: true }));

    renderControlledSettings(baselineTrack, updateTrack);
    updateInput(rowInput(datasetRows()[0], "Name"), "Accepted Dataset A");
    await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledOnce());
    renderControlledSettings(advancedTrack, updateTrack);
    renderControlledSettings(baselineTrack, updateTrack);
    await enterUrl(datasetRows()[0], updatedUrl);
    await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledTimes(2));

    expect(updateTrack).toHaveBeenLastCalledWith({
      config: {
        datasets: [
          { name: "Dataset A", url: updatedUrl },
          { name: "Dataset B", url: "DATASET_B_URL" },
        ],
      },
    });
  });

  it("adds and removes datasets while retaining stable rows and one required dataset", async () => {
    serveRanges((url) => (url === updatedUrl ? bed9 : 404));
    const { trackStore } = renderSettings({
      ...initialConfig,
      datasets: [...initialConfig.datasets, { name: "Dataset C", url: "DATASET_C_URL" }],
    });

    const [firstRow, middleRow, lastRow] = datasetRows();
    click(removeButton(middleRow));
    expect(datasetNames()).toEqual(["Dataset A", "Dataset C"]);
    expect(datasetRows()[0]).toBe(firstRow);
    expect(datasetRows()[1]).toBe(lastRow);
    expect(container?.contains(middleRow)).toBe(false);

    click(addButton());
    expect(datasetNames()).toEqual(["Dataset A", "Dataset C", "Dataset 3"]);
    expect(datasetRows()[0]).toBe(firstRow);
    expect(datasetRows()[1]).toBe(lastRow);

    // The track takes the new dataset only once it has a file to read.
    const stored = () => trackStore.getState().getTrack("bulkbed")?.config.datasets;
    await enterUrl(datasetRows()[2], "https://example.test/missing.bb");
    await vi.waitFor(() => expect(datasetRows()[2].textContent).toContain("returned HTTP 404"));
    expect(stored()).toHaveLength(2);
    await enterUrl(datasetRows()[2], updatedUrl);
    await vi.waitFor(() =>
      expect(stored()).toEqual([
        { name: "Dataset A", url: "DATASET_A_URL" },
        { name: "Dataset C", url: "DATASET_C_URL" },
        { name: "Dataset 3", url: updatedUrl },
      ]),
    );
    expect(addButton().disabled).toBe(false);

    click(removeButton(datasetRows()[2]));
    click(removeButton(datasetRows()[1]));
    expect(datasetNames()).toEqual(["Dataset A"]);
    expect(removeButton(datasetRows()[0]).disabled).toBe(true);
  });

  it("keeps the existing datasets when adding or removing one is rejected", async () => {
    serveRanges(() => bed9);
    const reject = vi.fn<(update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult>(
      () => ({ ok: false, code: "INVALID_TRACK", error: "Update rejected" }),
    );
    renderSettings(initialConfig, reject);
    click(removeButton(datasetRows()[0]));
    expect(datasetNames()).toEqual(["Dataset A", "Dataset B"]);
    click(addButton());
    await enterUrl(datasetRows()[2], updatedUrl);
    await vi.waitFor(() => expect(reject).toHaveBeenCalledTimes(2));
    // The dataset being added stays, saying why, until it's cancelled.
    expect(datasetRows()[2].textContent).toContain("Update rejected");
    click(datasetRows()[2].querySelector<HTMLElement>('[aria-label="Cancel dataset 3"]')!);
    expect(datasetNames()).toEqual(["Dataset A", "Dataset B"]);
  });

  it("preserves invalid drafts through controlled prop reconciliation", () => {
    const { rerender, updateTrack } = renderSettings();

    updateInput(rowInput(datasetRows()[0], "Name"), "");
    updateInput(rowInput(datasetRows()[0], "URL"), "");
    updateInput(gapInput(), "-2");

    expect(updateTrack).not.toHaveBeenCalled();
    expect(container?.textContent).toContain("Enter a non-negative number.");
    expect(container?.textContent).toContain("Enter a dataset name.");
    expect(container?.textContent).toContain("Enter a URL.");

    rerender({ ...initialConfig, gap: 8 });

    expect(gapInput().value).toBe("-2");
    expect(rowInput(datasetRows()[0], "Name").value).toBe("");
    expect(rowInput(datasetRows()[0], "URL").value).toBe("");
  });

  it("keeps a core-rejected complete draft visible", () => {
    vi.useFakeTimers();
    const updateTrack = vi.fn<
      (update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult
    >(() => ({ ok: false, code: "INVALID_TRACK", error: "Core rejected the update." }));
    const { rerender } = renderSettings(initialConfig, updateTrack);

    updateInput(rowInput(datasetRows()[0], "Name"), "Dataset A updated");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    rerender({ ...initialConfig });

    expect(rowInput(datasetRows()[0], "Name").value).toBe("Dataset A updated");
    expect(container?.textContent).toContain("Core rejected the update.");
  });

  it("reconciles externally controlled datasets without remounting unaffected rows", () => {
    const { rerender } = renderSettings();
    const [firstRow, secondRow] = datasetRows();

    rerender({
      gap: 8,
      rowHeight: 12,
      datasets: [
        { name: "Dataset A", url: "EXTERNAL_A_URL" },
        { name: "Dataset B", url: "DATASET_B_URL" },
        { name: "External dataset", url: "EXTERNAL_URL" },
      ],
    });

    const [, , externalRow] = datasetRows();
    expect(gapInput().value).toBe("8");
    expect(rowInput(datasetRows()[0], "URL").value).toBe("EXTERNAL_A_URL");
    expect(datasetRows()[0]).toBe(firstRow);
    expect(datasetRows()[1]).toBe(secondRow);

    rerender({
      gap: 8,
      rowHeight: 12,
      datasets: [
        { name: "Dataset A", url: "EXTERNAL_A_URL" },
        { name: "External dataset", url: "EXTERNAL_URL" },
      ],
    });

    expect(datasetRows()[0]).toBe(firstRow);
    expect(datasetRows()[1]).toBe(externalRow);
  });

  it("leaves an invalid draft behind when switching tracks with the same datasets", () => {
    const baselineTrack = createBulkBedTrack(initialConfig);
    const replacementTrack = {
      ...baselineTrack,
      base: { ...baselineTrack.base, id: "replacement-bulkbed" },
    };
    const updateTrack = vi.fn<
      (update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult
    >(() => ({ ok: true }));

    renderControlledSettings(baselineTrack, updateTrack);
    updateInput(rowInput(datasetRows()[0], "Name"), "");
    expect(rowInput(datasetRows()[0], "Name").value).toBe("");
    renderControlledSettings(replacementTrack, updateTrack);
    expect(datasetNames()).toEqual(["Dataset A", "Dataset B"]);
  });
});

function renderSettings(
  config = initialConfig,
  updateTrack = vi.fn<(update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult>(
    () => ({ ok: true }),
  ),
) {
  mount();
  const trackStore = createBulkBedStore(config);
  const applyUpdate = trackStore.getState().updateTrack;

  const rerender = (nextConfig: BulkBedConfig) => {
    act(() => {
      trackStore.getState().updateTrack<BulkBedConfig>("bulkbed", { config: nextConfig });
    });
  };

  act(() => {
    root?.render(
      <BulkBedSettingsHarness
        trackStore={trackStore}
        updateTrack={(update) => {
          const result = updateTrack(update);
          if (result.ok) applyUpdate("bulkbed", update);
          return result;
        }}
      />,
    );
  });
  return { rerender, trackStore, updateTrack };
}

function BulkBedSettingsHarness({
  trackStore: useTrackStore,
  updateTrack,
}: {
  trackStore: TrackStoreInstance;
  updateTrack: (update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult;
}) {
  const track = useTrackStore((state) => state.getTrack("bulkbed")) as
    | TrackInstance<BulkBedConfig, BulkBedRect>
    | undefined;
  if (!track) throw new Error("BulkBed track not found");
  return (
    <BulkBedSettings
      displayOptions={["full"]}
      updateTracksOfType={() => ({ ok: true })}
      track={track}
      updateTrack={updateTrack}
    />
  );
}

function createBulkBedStore(config: BulkBedConfig) {
  return createTrackStore({
    modules: [bulkBedModule],
    tracks: [createBulkBedTrack(config)],
  });
}

function createBulkBedTrack(config: BulkBedConfig, id = "bulkbed") {
  return bulkBedModule.create({
    base: {
      id,
      title: "BulkBed",
      height: 80,
      color: "#4b9560",
    },
    config,
  });
}

function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
}

function renderControlledSettings(
  track: TrackInstance<BulkBedConfig, BulkBedRect>,
  updateTrack: (update: TrackUpdate<BulkBedConfig, BulkBedRect>) => TrackMutationResult,
) {
  if (!root) mount();
  act(() =>
    root?.render(
      <BulkBedSettings
        displayOptions={["full"]}
        updateTracksOfType={() => ({ ok: true })}
        track={track}
        updateTrack={updateTrack}
      />,
    ),
  );
}

function gapInput() {
  const input = Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) => Array.from(candidate.labels ?? []).some((label) => label.textContent === "Gap"),
  );
  if (!input) throw new Error("Could not find the gap input");
  return input;
}

function datasetRows() {
  return Array.from(
    container?.querySelectorAll<HTMLElement>('section[aria-label^="Dataset "]') ?? [],
  );
}

function rowInput(row: HTMLElement, label: string) {
  const input = Array.from(row.querySelectorAll<HTMLInputElement>("input")).find((candidate) =>
    Array.from(candidate.labels ?? []).some(
      (candidateLabel) => candidateLabel.textContent?.replace(/\s*\*$/, "").trim() === label,
    ),
  );
  if (!input) throw new Error(`Could not find ${label} input`);
  return input;
}

function datasetNames() {
  return datasetRows().map((row) => rowInput(row, "Name").value);
}

function addButton() {
  const button = Array.from(container?.querySelectorAll("button") ?? []).find(
    (candidate) => candidate.textContent === "Add dataset",
  );
  if (!button) throw new Error("Could not find the add dataset button");
  return button;
}

function removeButton(row: HTMLElement) {
  const button = Array.from(row.querySelectorAll("button")).find(
    (candidate) => candidate.textContent === "Remove",
  );
  if (!button) throw new Error("Could not find a remove dataset button");
  return button;
}

function updateInput(input: HTMLInputElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!valueSetter) throw new Error("Could not set input value");

  act(() => {
    valueSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Types a dataset's URL and presses Enter, which checks its file at once. */
async function enterUrl(row: HTMLElement, url: string) {
  const input = rowInput(row, "URL");
  updateInput(input, url);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
  });
}

function click(element: HTMLElement) {
  act(() => element.click());
}
