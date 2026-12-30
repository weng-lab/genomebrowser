// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { bamModule, type BamConfigInput } from "@weng-lab/genomebrowser-tracks/bam";
import { enter, field, typeInto } from "../settings/fields";
import { readerFixture, serveRanges } from "../fixtures/rangeHost";
import { mountTrack, type MountedTrack } from "../mountTrack";

afterEach(() => vi.unstubAllGlobals());

let view: MountedTrack;
let container: HTMLDialogElement;
const defaults = bamModule.create({
  base: { id: "bam", title: "BAM" },
  config: { url: "YOUR_URL_HERE", indexUrl: "YOUR_URL_HERE" },
}).config;
/** Mounts a BAM track in a browser and opens its settings the way a user does. */
async function setup(source: "host" | "user", config: Partial<BamConfigInput> = {}) {
  view = await mountTrack({
    module: bamModule,
    track: {
      source,
      base: { id: "bam", title: "BAM" },
      config: { url: "YOUR_URL_HERE", indexUrl: "YOUR_URL_HERE", ...config },
    },
    data: { records: [], reference: [] },
    region: { chromosome: "chr1", start: 0, end: 1000 },
  });
  container = await view.openSettings();
  const mountedView = view;
  /** The track config the browser stores after the panel's updates. */
  return () => bamModule.validate(mountedView.trackStore.getState().getTrack("bam")).config;
}
const settle = (update: () => unknown) => view.settle(update);
const inputFor = (name: string) => field(container, name);

describe("BAM settings", () => {
  it("commits an index that fits the BAM file and exposes filtering and display controls", async () => {
    const url = "https://example.test/a.bam";
    const indexUrl = "https://example.test/other.bai";
    const files: Record<string, Uint8Array> = {
      [url]: readerFixture("bam/bamExample.bam"),
      [indexUrl]: readerFixture("bam/bamExample.bam.bai"),
    };
    serveRanges((requested) => files[requested], { allowWholeFiles: true });
    const config = await setup("user", { url });
    const index = inputFor("BAI URL");
    typeInto(index, indexUrl);
    expect(config()).toEqual({ ...defaults, url });
    await settle(() =>
      index.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    await vi.waitFor(() => expect(config().indexUrl).toBe(indexUrl));
    await settle(() => inputFor("Show duplicate reads").click());
    expect(config().filters).toEqual({ ...defaults.filters, includeDuplicates: false });
  });
  it("locks all host-owned source URLs while allowing display settings", async () => {
    await setup("host");
    const urls = container.querySelectorAll<HTMLInputElement>('input[type="url"]');
    expect(urls).toHaveLength(3);
    expect([...urls].every((input) => input.disabled)).toBe(true);
    expect(inputFor("Show duplicate reads").disabled).toBe(false);
    expect(container.querySelector('[role="combobox"]')?.getAttribute("aria-disabled")).not.toBe(
      "true",
    );
  });
});

it("allows fractional row heights while enforcing the integer alignment row limit", async () => {
  const config = await setup("user");
  const rowHeight = inputFor("Row height");
  const maxRows = inputFor("Maximum rows");
  await enter(rowHeight, "12.5");
  await enter(maxRows, "12.5");
  expect(maxRows.getAttribute("aria-invalid")).toBe("true");
  expect(config().alignments).toEqual({ ...defaults.alignments, rowHeight: 12.5 });
  await enter(maxRows, "10001");
  expect(maxRows.getAttribute("aria-invalid")).toBe("true");
  await enter(maxRows, "10000");
  expect(maxRows.getAttribute("aria-invalid")).toBe("false");
  expect(config().alignments).toEqual({ ...defaults.alignments, rowHeight: 12.5, maxRows: 10000 });
});

it("uses explicit strand controls and commits whole strand color groups for host tracks", async () => {
  const config = await setup("host");
  const labels = [...container.querySelectorAll("label")];
  expect(labels.some((label) => label.textContent?.replace(/\s*\*$/, "").trim() === "Color")).toBe(
    false,
  );
  // Each commit keeps the stored color of the other strand, including earlier edits.
  for (const [name, value, expected] of [
    ["Forward color", "#123456", { forward: "#123456", reverse: defaults.strandColors.reverse }],
    ["Reverse color", "#654321", { forward: "#123456", reverse: "#654321" }],
  ] as const) {
    const input = inputFor(name);
    expect(input.disabled).toBe(false);
    await enter(input, value);
    expect(config().strandColors).toEqual(expected);
  }
});

it("shows controls for enabled sections and keeps at least one section visible", async () => {
  const config = await setup("user");
  const text = container.textContent;
  expect(text).toContain("Coverage height");
  expect(text).toContain("Row height");
  expect(text).not.toContain("Minimum supporting alignments");
  await settle(() => inputFor("Splice junctions").click());
  expect(config().junctions).toEqual({ ...defaults.junctions, show: true });
  expect(container.textContent).toContain("Minimum supporting alignments");
  expect(inputFor("Coverage").disabled).toBe(false);

  await setup("user", { alignments: { show: false } });
  expect(inputFor("Coverage").disabled).toBe(true);
  expect(container.textContent).not.toContain("Row height");
  expect(container.textContent).toContain("Strand colors");
  expect(container.textContent).toContain("Forward color");
  expect(container.textContent).toContain("Reverse color");
  expect(container.textContent).not.toContain("Coverage color");
  expect(container.textContent).not.toContain("Junction color");
  expect(container.textContent).toContain("Enable Alignments above");
  expect(container.textContent).not.toContain("Show letters ·");
});

it("rejects unsafe intron spans and allows a valid span to be cleared", async () => {
  const config = await setup("user", { junctions: { show: true, maximumSpan: 100 } });
  const input = inputFor("Maximum intron span (bp)");
  for (const invalid of ["9007199254740992", "9".repeat(400)]) {
    await enter(input, invalid);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(config().junctions.maximumSpan).toBe(100);
  }
  await enter(input, String(Number.MAX_SAFE_INTEGER));
  expect(input.getAttribute("aria-invalid")).toBe("false");
  expect(config().junctions.maximumSpan).toBe(Number.MAX_SAFE_INTEGER);
  await enter(input, "");
  expect(input.getAttribute("aria-invalid")).toBe("false");
  expect(config().junctions.maximumSpan).toBeUndefined();
});

it("accepts a positive coverage maximum, rejects invalid limits, and clears to auto", async () => {
  const config = await setup("user");
  const input = inputFor("Forward maximum");
  expect(input.value).toBe("");
  expect(input.placeholder).toBe("Auto");
  for (const invalid of ["0", "-1", "Infinity", "oops"]) {
    await enter(input, invalid);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(config()).toEqual(defaults);
  }
  await enter(input, "2.5");
  expect(config().coverage).toEqual({
    ...defaults.coverage,
    scale: { mode: "fixed", forwardMax: 2.5 },
  });
  await enter(input, " ");
  expect(input.getAttribute("aria-invalid")).toBe("false");
  expect(config().coverage).toEqual({ ...defaults.coverage, scale: { mode: "auto" } });
  const toggle = inputFor("Show clamp indicators");
  expect(toggle.checked).toBe(true);
  await settle(() => toggle.click());
  expect(config().coverage).toEqual({ ...defaults.coverage, showClampIndicators: false });
});

it("edits or clears one strand limit while preserving the other", async () => {
  const config = await setup("user", {
    coverage: { scale: { mode: "fixed", forwardMax: 3, reverseMax: 7 } },
  });
  const forward = inputFor("Forward maximum");
  const reverse = inputFor("Reverse maximum");
  expect(forward.value).toBe("3");
  expect(reverse.value).toBe("7");
  await enter(forward, "");
  expect(config().coverage.scale).toEqual({ mode: "fixed", reverseMax: 7 });
  expect(forward.value).toBe("");
  await enter(reverse, "9");
  expect(config().coverage.scale).toEqual({ mode: "fixed", reverseMax: 9 });
  expect(reverse.value).toBe("9");
  await enter(forward, "3");
  expect(config().coverage.scale).toEqual({ mode: "fixed", forwardMax: 3, reverseMax: 9 });
});
