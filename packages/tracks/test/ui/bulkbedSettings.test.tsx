// @vitest-environment jsdom
import { bulkBedModule } from "@weng-lab/genomebrowser-tracks/bulkbed";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { button, enter, field, typeInto } from "../settings/fields";

const datasets = [
  { name: "Dataset A", url: "DATASET_A_URL" },
  { name: "Dataset B", url: "DATASET_B_URL" },
];
const base = { id: "bulkbed", title: "BulkBed" };
const config = { datasets, gap: 4, rowHeight: 12 };
const bed9 = singleRecordBigBed(["a", "0", "+", "0", "0", "0"]);
const url = "https://example.test/updated.bb";

afterEach(() => vi.unstubAllGlobals());

async function openDatasets(source: "host" | "user" = "user") {
  const view = await mountTrack({
    module: bulkBedModule,
    track: { base, config, source },
    data: [[], []],
    region: { chromosome: "chr1", start: 0, end: 100 },
  });
  let dialog = await view.openSettings();
  return {
    view,
    get dialog() {
      return dialog;
    },
    stored: () => bulkBedModule.validate(view.trackStore.getState().getTrack(base.id)).config,
    input: (index: number, label: string) => field(row(dialog, index), label),
    click: (name: string) => view.settle(() => button(dialog, name).click()),
    async reopen() {
      dialog = await view.openSettings();
    },
  };
}

function row(scope: ParentNode, index: number) {
  const element = scope.querySelector<HTMLElement>(`[aria-label="Dataset ${index}"]`);
  if (!element) throw new Error(`Missing dataset ${index}`);
  return element;
}

it("locks hosted files without locking dataset names or spacing", async () => {
  const { dialog, input, stored } = await openDatasets("host");
  expect(input(1, "URL").disabled).toBe(true);
  expect(input(2, "URL").disabled).toBe(true);
  expect(button(dialog, "Add dataset").disabled).toBe(true);
  await enter(input(2, "Name"), "Peaks");
  await enter(field(dialog, "Gap"), "6.5");
  expect(stored()).toMatchObject({
    gap: 6.5,
    datasets: [datasets[0], { name: "Peaks", url: "DATASET_B_URL" }],
  });
});

it("edits a file after undo without replaying a discarded name or replacing its neighbor", async () => {
  serveRanges(() => bed9);
  const { view, input, stored } = await openDatasets();
  await enter(input(1, "Name"), "Discard this");
  expect(stored().datasets[0].name).toBe("Discard this");
  await view.update({ config: { datasets } });
  await enter(input(1, "URL"), url);
  await vi.waitFor(() =>
    expect(stored().datasets).toEqual([{ name: "Dataset A", url }, datasets[1]]),
  );
});

it("keeps a draft on its dataset across a reorder and a settings update", async () => {
  const { view, dialog, input, stored } = await openDatasets();
  const name = input(2, "Name");
  act(() => name.focus());
  typeInto(name, "");
  typeInto(field(dialog, "Gap"), "-2");
  expect(dialog.textContent).toContain("Enter a dataset name.");
  expect(dialog.textContent).toContain("Enter a non-negative number.");
  await view.update({ config: { datasets: [datasets[1], datasets[0]], gap: 8 } });
  expect(document.activeElement).toBe(input(1, "Name"));
  expect(input(1, "Name").value).toBe("");
  expect(input(2, "Name").value).toBe("Dataset A");
  expect(field(dialog, "Gap").value).toBe("-2");
  expect(stored().gap).toBe(8);
  await enter(input(1, "Name"), "Peaks");
  expect(stored().datasets[0]).toEqual({ name: "Peaks", url: "DATASET_B_URL" });
});

it("adds a dataset only after its file passes and keeps at least one dataset", async () => {
  serveRanges((requested) => (requested === url ? bed9 : 404));
  const { dialog, click, input, stored } = await openDatasets();
  await click("Add dataset");
  await enter(input(3, "URL"), "https://example.test/missing.bb");
  await vi.waitFor(() => expect(row(dialog, 3).textContent).toContain("returned HTTP 404"));
  expect(stored().datasets).toEqual(datasets);
  await enter(input(3, "URL"), url);
  await vi.waitFor(() =>
    expect(stored().datasets).toEqual([...datasets, { name: "Dataset 3", url }]),
  );

  await click("Remove dataset 2");
  expect(input(2, "Name").value).toBe("Dataset 3");
  await click("Remove dataset 1");
  expect(stored().datasets).toEqual([{ name: "Dataset 3", url }]);
  expect(button(dialog, "Remove dataset 1").disabled).toBe(true);
});

/** Hold the first range request so the user can close the dialog or cancel the addition. */
function holdFile() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetch = serveRanges(() => bed9);
  const serve = fetch.getMockImplementation()!;
  fetch.mockImplementationOnce(async (...args) => {
    await held;
    return serve(...args);
  });
  return {
    started: () => vi.waitFor(() => expect(fetch).toHaveBeenCalled()),
    answer: () =>
      act(async () => {
        release();
      }),
  };
}

it("cancels a pending file check without carrying it into the next addition", async () => {
  const file = holdFile();
  const { input, click, stored } = await openDatasets();
  await click("Add dataset");
  await enter(input(3, "URL"), url);
  await file.started();
  await click("Cancel dataset 3");
  await click("Add dataset");
  await file.answer();
  expect(input(3, "URL").value).toBe("");
  expect(stored().datasets).toEqual(datasets);
});

it.each(["open", "closed"])(
  "finishes a pending addition once with the settings %s",
  async (state) => {
    const file = holdFile();
    const { input, click, stored, reopen } = await openDatasets();
    await click("Add dataset");
    await enter(input(3, "Name"), "Peaks");
    await enter(input(3, "URL"), url);
    await file.started();
    await click("Close settings");
    if (state === "open") {
      await reopen();
      expect(input(3, "Name").value).toBe("Peaks");
    }
    await file.answer();
    await vi.waitFor(() =>
      expect(stored().datasets).toEqual([...datasets, { name: "Peaks", url }]),
    );
    if (state === "closed") await reopen();
    expect(input(3, "Name").value).toBe("Peaks");
  },
);

// A host can refuse an otherwise valid change. Exercise that public callback directly.
it("keeps rejected drafts editable until the host switches tracks", async ({ onTestFinished }) => {
  serveRanges(() => bed9);
  const Settings = bulkBedModule.settingsComponent!;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  const show = (id: string) =>
    act(() =>
      root.render(
        <Settings
          displayOptions={["full"]}
          track={bulkBedModule.create({ base: { ...base, id }, config })}
          updateTrack={() => ({ ok: false, code: "INVALID_TRACK", error: "Update rejected" })}
          updateTracksOfType={() => ({ ok: true })}
        />,
      ),
    );
  show("original");
  act(() => button(container, "Remove dataset 1").click());
  expect(field(row(container, 1), "Name").value).toBe("Dataset A");
  act(() => button(container, "Add dataset").click());
  await enter(field(row(container, 3), "URL"), url);
  await vi.waitFor(() => expect(row(container, 3).textContent).toContain("Update rejected"));
  act(() => button(container, "Cancel dataset 3").click());
  await enter(field(row(container, 1), "Name"), "Edited");
  expect(row(container, 1).textContent).toContain("Update rejected");
  expect(field(row(container, 1), "Name").value).toBe("Edited");
  show("replacement");
  expect(field(row(container, 1), "Name").value).toBe("Dataset A");
});
