// @vitest-environment jsdom
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { readerFixture, serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { button, enter, field, typeInto } from "../settings/fields";

const strand = (side: string) => ({
  cpg: { url: `https://example.test/${side}-cpg.bw` },
  chg: { url: `https://example.test/${side}-chg.bw` },
  chh: { url: `https://example.test/${side}-chh.bw` },
  depth: { url: `https://example.test/${side}-depth.bw` },
});
const urls = { plusStrand: strand("plus"), minusStrand: strand("minus") };

async function openMethylation(source: "host" | "user") {
  const view = await mountTrack({
    module: methylCModule,
    track: {
      base: { id: "methyl", title: "Methylation" },
      source,
      config: { urls, maskCpgByCoverage: true },
    },
    data: [[], [], [], [], [], [], [], []],
    region: { chromosome: "chr1", start: 0, end: 100 },
  });
  const dialog = await view.openSettings();
  const config = () => methylCModule.validate(view.trackStore.getState().getTrack("methyl")).config;
  return { view, dialog, config, input: (name: string) => field(dialog, name) };
}

afterEach(() => vi.unstubAllGlobals());

it("locks the host's eight files while preserving independent changes to the display", async () => {
  const { config, input } = await openMethylation("host");
  for (const side of ["Plus", "Minus"]) {
    for (const channel of ["CpG", "CHG", "CHH", "Depth"]) {
      expect(input(`${side}-strand ${channel} URL`).disabled).toBe(true);
    }
  }
  const original = config().colors;
  await enter(input("Depth color"), "#663399");
  await enter(input("CHH color"), "#112233");
  act(() => input("Mask CpG by coverage").click());
  expect(config().colors).toEqual({ ...original, chh: "#112233", depth: "#663399" });
  expect(config().maskCpgByCoverage).toBe(false);
});

it("edits one channel after an undo without reapplying the discarded file", async () => {
  const file = readerFixture("bigwig/basic.bw");
  serveRanges(() => file);
  const { view, config, input } = await openMethylation("user");
  const first = "https://example.test/first.bw";
  const second = "https://example.test/second.bw";
  await enter(input("Plus-strand CpG URL"), first);
  await vi.waitFor(() => expect(config().urls.plusStrand.cpg.url).toBe(first));

  await view.update({ config: { urls } });
  await enter(input("Plus-strand CHG URL"), second);
  await vi.waitFor(() => expect(config().urls.plusStrand.chg.url).toBe(second));
  expect(config().urls).toEqual({
    ...urls,
    plusStrand: { ...urls.plusStrand, chg: { url: second } },
  });
});

it("requires both bounds, keeping the first draft on blur until the user completes the pair", async () => {
  const { dialog, config, input } = await openMethylation("user");
  const minimum = input("Minimum");
  const maximum = input("Maximum");
  act(() => minimum.focus());
  typeInto(minimum, "0");
  act(() => maximum.focus());
  expect(config().range).toBeUndefined();
  expect(minimum.value).toBe("0");
  expect(dialog.textContent).toContain("Enter both minimum and maximum.");
  await enter(maximum, "10");
  expect(config().range).toEqual({ min: 0, max: 10 });
  await enter(minimum, "");
  expect(config().range).toEqual({ min: 0, max: 10 });
  act(() => button(dialog, "Use automatic range").click());
  expect(config().range).toBeUndefined();
  expect(maximum.value).toBe("");
});
