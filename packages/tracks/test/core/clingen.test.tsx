// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { renderWithProbe } from "@weng-lab/render-probe";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  hg38,
  type TrackFetchContext,
} from "@weng-lab/genomebrowser";
import {
  clinGenModule,
  createClinGenTrackSet,
  type ClinGenConfig,
  type ClinGenDisplay,
} from "@weng-lab/genomebrowser-tracks/clingen";
import { clinGenFiles, serveClinGen } from "../fixtures/clingen";
import { mountTrack } from "../mountTrack";
import { exportTrackSvg } from "../exportTrackSvg";
import { createResources } from "../trackResources";

const region = { chromosome: "chr17", start: 43_000_000, end: 43_100_000 };
const zoomed = { ...region, start: 43_050_000, end: 43_051_000 };
const empty = { ...region, start: 0, end: 1_000 };
const wide = { ...region, start: 41_000_000, end: 46_000_000 };
const { tracks } = createClinGenTrackSet();

function context(index: number, target = region): TrackFetchContext<ClinGenConfig> {
  return {
    track: tracks[index],
    demand: {
      assembly: hg38,
      region: target,
      visibleRegion: target,
      width: 1000,
      basePairDetail: false,
    },
    resources: createResources(),
  };
}

function mount(index: number, display: ClinGenDisplay, target = region) {
  const { base, config } = tracks[index];
  return mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display }, config },
    region: target,
    assembly: hg38,
  });
}

afterEach(() => vi.unstubAllGlobals());

it("decodes each hg38 schema, preserving source colors, coordinates and case-sensitive fields", async () => {
  serveClinGen();
  const decoded = await Promise.all(tracks.map((_, index) => clinGenModule.fetch(context(index))));
  expect(decoded.map((items) => items.length)).toEqual([1, 1, 2, 1]);
  expect(decoded[0][0]).toMatchObject({
    dataset: "clinGenHaplo",
    name: "BRCA1",
    start: 43044294,
    end: 43170327,
    haploScore: "3",
    mondoID: "MONDO:0700268",
    color: "rgb(255,0,0)",
  });
  expect(decoded[1][0]).toMatchObject({
    dataset: "clinGenTriplo",
    triploScore: "0",
    color: "rgb(128,128,128)",
  });
  expect(decoded[2]).toMatchObject([
    {
      dataset: "clinGenGeneDisease",
      geneSymbol: "BRCA1",
      Classification: "Definitive",
      Inheritance: "AR",
      color: "rgb(120,0,170)",
    },
    { Inheritance: "AD", ClinGenURL: "CGGCIEX:assertion_9972" },
  ]);
  expect(decoded[3][0]).toMatchObject({
    dataset: "clinGenCspec",
    end: 43170245,
    status: "Released",
    color: "rgb(0,0,0)",
  });
  expect(await clinGenModule.fetch(context(0, zoomed))).toEqual(decoded[0]);
  expect(await clinGenModule.fetch(context(0, wide))).toEqual(decoded[0]);
  expect(await clinGenModule.fetch(context(0, empty))).toEqual([]);
});

it("rejects a same-width mismatched source, non-hg38 assembly, missing file, and aborted fetch", async () => {
  const fetch = serveClinGen({ ...clinGenFiles, clinGenTriplo: clinGenFiles.clinGenHaplo });
  await expect(clinGenModule.fetch(context(1))).rejects.toThrow("UCSC clinGenTriplo");
  const input = context(0);
  const { demand } = input;
  await expect(
    clinGenModule.fetch({ ...input, demand: { ...demand, assembly: { ...hg38, id: "hg19" } } }),
  ).rejects.toThrow("require the hg38");
  const controller = new AbortController();
  controller.abort();
  const requestCount = fetch.mock.calls.length;
  await expect(clinGenModule.fetch({ ...input, signal: controller.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(fetch).toHaveBeenCalledTimes(requestCount);
  serveClinGen({});
  await expect(clinGenModule.fetch(context(0))).rejects.toThrow("404");
});

it.each(["dense", "pack", "full"] as const)(
  "draws %s BigBed features with accurate colors, clipping, labels and overlap handling",
  async (display) => {
    serveClinGen();
    const view = await mount(2, display);
    const rects = [...view.content.querySelectorAll('rect[role="button"]')];
    expect(rects).toHaveLength(2);
    expect(rects.map((rect) => rect.getAttribute("fill"))).toEqual([
      "rgb(120,0,170)",
      "rgb(120,0,170)",
    ]);
    expect(Number(rects[0].getAttribute("x"))).toBeCloseTo(442.94);
    expect(Number(rects[0].getAttribute("width"))).toBeCloseTo(557.06);
    expect(view.height).toBe(display === "dense" ? 18 : 36);
    const labels = [...view.content.querySelectorAll("text")]
      .map((label) => label.textContent)
      .sort();
    expect(labels).toEqual(
      display === "dense"
        ? []
        : [
            "Fanconi anemia, complementation group S",
            "breast-ovarian cancer, familial, susceptibility to, 1",
          ],
    );
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/clingen.${display}.svg`,
    );
  },
);

it("packs separated features in one row and gives each feature its own row in full", async () => {
  serveClinGen();
  const [first, second] = await clinGenModule.fetch(context(2));
  const { base, config } = tracks[2];
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "pack" }, config },
    data: [
      { ...first, name: "One", start: 43_010_000, end: 43_020_000 },
      { ...second, name: "Two", start: 43_070_000, end: 43_080_000 },
    ],
    region,
    assembly: hg38,
  });
  expect(view.height).toBe(18);
  await view.update({ base: { display: "full" } });
  expect(view.height).toBe(36);
});

it("opens source-specific details and external links from a selected feature", async () => {
  serveClinGen();
  const view = await mount(3, "dense", zoomed);
  const feature = view.content.querySelector('rect[role="button"]')!;
  expect(feature.getAttribute("x")).toBe("0");
  expect(feature.getAttribute("width")).toBe("1000");
  await view.hover(feature);
  expect(view.tooltip?.textContent).toContain("BRCA1-related cancer predisposition");
  expect(view.tooltip?.textContent).toContain("Released");
  await view.click(feature);
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("ENIGMA BRCA1 and BRCA2 Variant Curation Expert Panel");
  expect([...dialog.querySelectorAll("a")].map((link) => link.href)).toEqual([
    "https://cspec.genome.network/cspec/ui/svi/doc/GN092",
    "http://clinicalgenome.org/affiliation/50087",
  ]);
  await act(async () => dialog.querySelector("button")!.click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
});

it("opens details from the keyboard and discards them when the source changes", async () => {
  serveClinGen();
  const { base, config } = tracks[3];
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "dense" }, config },
    data: await clinGenModule.fetch(context(3, zoomed)),
    region: zoomed,
    assembly: hg38,
  });
  const feature = view.content.querySelector('rect[role="button"]')!;
  const key = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await view.hover(feature);
  await view.settle(() => feature.dispatchEvent(key));
  expect(key.defaultPrevented).toBe(true);
  expect(view.tooltip).toBeNull();
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("ENIGMA");
  await view.update({ config: { url: "https://example.test/replacement.bb" } });
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  await view.update({ config: { url: config.url } });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it.each(["v1", "v2"] as const)("retains host details through a zoom in %s", async (engine) => {
  serveClinGen();
  const { base, config } = tracks[3];
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn<(trackId: string) => void>();
  const view = await mountTrack({
    engine,
    module: clinGenModule,
    track: { base: { ...base, display: "dense" }, config },
    region: zoomed,
    assembly: hg38,
    featureDetails: { onOpen, containers: new Map([[base.id, details]]) },
  });
  expect(details.textContent).toBe("Select a feature in this track to see its details.");
  await view.click(view.content.querySelector('rect[role="button"]')!);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(base.id);
  expect(details.querySelector("h2")?.textContent).toBe("BRCA1");
  expect(details.textContent).toContain("ENIGMA BRCA1 and BRCA2 Variant Curation Expert Panel");
  expect([...details.querySelectorAll("a")].map((link) => link.href)).toEqual([
    "https://cspec.genome.network/cspec/ui/svi/doc/GN092",
    "http://clinicalgenome.org/affiliation/50087",
  ]);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  // The host keeps the selection through both v1 remounts and v2 previews.
  const original = view.content;
  await view.setView({ region: { ...zoomed, start: zoomed.start - 500, end: zoomed.end + 500 } });
  expect(view.content === original).toBe(engine === "v2");
  expect(details.textContent).toContain("ENIGMA BRCA1 and BRCA2 Variant Curation Expert Panel");
  // A new source drops the details, as it closes the track's own window.
  const stale = "The track's data changed. Select a feature in this track to see its details.";
  await view.update({ config: { url: `${config.url}?moved` } });
  expect(details.textContent).toBe(stale);
  // Restoring the old source does not bring the old selection back.
  await view.update({ config: { url: config.url } });
  expect(details.textContent).toBe(stale);
});

it("drops details in the host's container when only the track's dataset changes", async () => {
  serveClinGen();
  const [item] = await clinGenModule.fetch(context(3, zoomed));
  const { base, config } = tracks[3];
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "dense" }, config },
    data: [item],
    region: zoomed,
    assembly: hg38,
    featureDetails: { onOpen: vi.fn(), containers: new Map([[base.id, details]]) },
  });
  await view.click(view.content.querySelector('rect[role="button"]')!);
  expect(details.querySelector("h2")?.textContent).toBe("BRCA1");
  await view.update({ config: { dataset: "clinGenHaplo" } });
  expect(details.textContent).toBe(
    "The track's data changed. Select a feature in this track to see its details.",
  );
});

it("keeps overscan rectangles for panning without adding labels or tab stops", async () => {
  serveClinGen();
  const [first] = await clinGenModule.fetch(context(2));
  const { base, config } = tracks[2];
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "pack" }, config },
    data: [
      { ...first, name: "Left overscan", start: 42_980_000, end: 42_999_000 },
      { ...first, name: "Visible", start: 43_040_000, end: 43_050_000 },
      { ...first, name: "Right overscan", start: 43_101_000, end: 43_120_000 },
    ],
    region: { ...region, start: 42_900_000, end: 43_200_000 },
    visibleRegion: region,
    width: 3000,
    assembly: hg38,
  });

  const labels = () => [...view.content.querySelectorAll("text")].map((label) => label.textContent);
  const tabStops = () =>
    [...view.content.querySelectorAll('rect[tabindex="0"]')].map((rect) =>
      rect.getAttribute("aria-label"),
    );
  expect(view.content.querySelectorAll("rect")).toHaveLength(4);
  expect(labels()).toEqual(["Visible"]);
  expect(tabStops()).toEqual(["Visible"]);

  await view.setView({
    visibleRegion: { ...region, start: 42_970_000, end: 43_070_000 },
  });
  expect(labels()).toEqual(["Left overscan", "Visible"]);
  expect(tabStops()).toEqual(["Left overscan", "Visible"]);
});

it("applies the Full row limit from track settings and reports omitted annotations", async () => {
  serveClinGen();
  const [first] = await clinGenModule.fetch(context(2));
  const { base, config } = tracks[2];
  const visible = Array.from({ length: 125 }, (_, index) => {
    const start = region.start + index * 100;
    return { ...first, name: `Annotation ${index + 1}`, start, end: start + 50 };
  });
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "full" }, config },
    data: [{ ...first, start: 42_980_000, end: 42_999_000 }, ...visible],
    region: { ...region, start: 42_900_000, end: 43_200_000 },
    visibleRegion: region,
    width: 3000,
    assembly: hg38,
  });

  const features = view.content.querySelectorAll('rect[role="button"]');
  expect(features).toHaveLength(100);
  expect(features[99].getAttribute("aria-label")).toBe("Annotation 100");
  expect(view.container.textContent).toContain("25 more annotations not drawn");
  expect(view.height).toBe(1814);

  await view.setView({ visibleRegion: { ...region, end: region.start + 10_000 } });
  expect(view.container.textContent).not.toContain("more annotations not drawn");
  expect(view.height).toBe(1800);

  const dialog = await view.openSettings();
  const limit = [...dialog.querySelectorAll("input")].find(
    (input) => input.labels?.[0]?.textContent === "Maximum rows",
  );
  if (!limit) throw new Error("Expected a Maximum rows setting");
  expect(limit.value).toBe("100");
  const setLimit = async (value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(limit, value);
      limit.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      limit.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
  };

  await setLimit("0");
  expect(limit.getAttribute("aria-invalid")).toBe("true");
  expect(view.trackStore.getState().getTrack(base.id)?.config).toMatchObject({ maxRows: 100 });
  await setLimit("50");
  expect(limit.getAttribute("aria-invalid")).toBe("false");
  expect(view.content.querySelectorAll('rect[role="button"]')).toHaveLength(50);
  expect(view.container.textContent).toContain("50 more annotations not drawn (row limit 50)");
  expect(view.height).toBe(914);

  const saved = view.trackStore.getState().getTrack(base.id);
  const restored = createTrackStore({
    modules: [clinGenModule],
    tracks: [JSON.parse(JSON.stringify(saved))],
  });
  expect(restored.getState().getTrack(base.id)?.config).toMatchObject({ maxRows: 50 });
});

it("dispatches a host click handler in place of opening ClinGen details", async () => {
  serveClinGen();
  const [item] = await clinGenModule.fetch(context(3, zoomed));
  const { base, config } = tracks[3];
  const onClick = vi.fn();
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "dense" }, config },
    interaction: { onClick },
    data: [item],
    region: zoomed,
    assembly: hg38,
  });

  const feature = view.content.querySelector('rect[role="button"]')!;
  await view.click(feature);
  expect(onClick).toHaveBeenCalledExactlyOnceWith(
    item,
    expect.objectContaining({ type: "clingen" }),
  );
  onClick.mockClear();
  const press = (key: string) =>
    view.settle(() => feature.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
  await press("a");
  expect(onClick).not.toHaveBeenCalled();
  await press(" ");
  expect(onClick).toHaveBeenCalledExactlyOnceWith(
    item,
    expect.objectContaining({ type: "clingen" }),
  );
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

const credentialedSource = new URL("https://example.test/curation");
credentialedSource.username = "fixture-user";
credentialedSource.password = "fixture-password";

it.each([
  ["a disallowed protocol", "data:text/plain,annotation"],
  ["embedded credentials", credentialedSource.href],
])("filters a source link with %s from ClinGen details", async (_reason, url) => {
  serveClinGen();
  const [item] = await clinGenModule.fetch(context(3, zoomed));
  if (item.dataset !== "clinGenCspec") throw new Error("Expected a VCEP record");
  const { base, config } = tracks[3];
  const view = await mountTrack({
    module: clinGenModule,
    track: { base: { ...base, display: "dense" }, config },
    data: [{ ...item, disease: `<a href="${url}">Example disease &amp; O&#39;Brien<br>&#65;</a>` }],
    region: zoomed,
    assembly: hg38,
  });

  await view.click(view.content.querySelector('rect[role="button"]')!);
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("Example disease & O'Brien&#65;");
  expect([...dialog.querySelectorAll("a")].map((link) => link.href)).toEqual([
    "http://clinicalgenome.org/affiliation/50087",
  ]);
});

it("keeps the four tracks in one set, and restores the group's independent child settings", async () => {
  serveClinGen();
  const options = createClinGenTrackSet();
  const modules = [clinGenModule];
  const browserStore = createBrowserStore({ assembly: hg38, region, trackWidth: 1000 });
  const trackStore = createTrackStore({ modules, ...options });
  const probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  try {
    expect(document.querySelectorAll("[data-track-set-id]")).toHaveLength(1);
    expect(trackStore.getState().trackSets[0]).toMatchObject({
      id: "clingen",
      title: "ClinGen",
      trackIds: tracks.map(({ base }) => base.id),
      allowTrackTransfer: false,
    });
    const dots = document.querySelector<HTMLButtonElement>(
      '[aria-label="Actions for track set ClinGen"]',
    )!;
    await probe.measure(() => dots.click());
    const settings = document.querySelector<HTMLButtonElement>(
      '[aria-label="Settings for track set ClinGen"]',
    )!;
    await probe.measure(() => settings.click());
    const checkbox = document.querySelector<HTMLInputElement>(
      '[aria-label="Show ClinGen Triplosensitivity"]',
    )!;
    await probe.measure(() => checkbox.click());
    expect(document.querySelector('[data-track-id="clinGenTriplo"]')).toBeNull();
    expect(document.querySelector('[data-track-id="clinGenHaplo"]')).not.toBeNull();
    await probe.measure(() => {
      expect(trackStore.getState().updateTrackSetDisplay("clingen", "pack")).toEqual({ ok: true });
      expect(trackStore.getState().updateTrackSet("clingen", { visible: false })).toEqual({
        ok: true,
      });
    });
    expect(document.querySelectorAll("[data-track-id]")).toHaveLength(0);
    const { tracks: savedTracks, trackSets: savedSets, hiddenTrackIds } = trackStore.getState();
    const snapshot = JSON.parse(
      JSON.stringify({ tracks: savedTracks, trackSets: savedSets, hiddenTrackIds }),
    ) as typeof options & { hiddenTrackIds: string[] };
    const restored = createTrackStore({ ...snapshot, modules }).getState();
    expect(restored.trackSets[0].visible).toBe(false);
    expect(restored.hiddenTrackIds).toEqual(["clinGenTriplo"]);
    expect(restored.tracks.map(({ base }) => base.display)).toEqual([
      "pack",
      "pack",
      "pack",
      "pack",
    ]);
  } finally {
    probe.unmount();
  }
});
