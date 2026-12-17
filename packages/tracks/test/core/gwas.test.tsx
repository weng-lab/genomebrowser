// @vitest-environment jsdom
import { hg38, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import { checkGwasFiles, gwasModule, type GwasDisplay } from "@weng-lab/genomebrowser-tracks/gwas";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const base = { id: "gwas", title: "GWAS Catalog" };
const config = { url: "https://example.test/gwasCatalog.bb" };
const region = { chromosome: "chr1", start: 0, end: 400 };
const autoSql = [
  "chrom chromStart chromEnd name pubMedID author pubDate journal title trait",
  "initSample replSample region genes riskAllele riskAlFreq pValue pValueDesc orOrBeta ci95 platform cnv",
]
  .join(" ")
  .split(" ")
  .map((name) => `string ${name};`)
  .join("\n");

const columns = [
  "rs100",
  "35173190",
  "A Author",
  "2022-02-16",
  "Example Journal",
  "Example association study",
  "Example trait",
  "200 cases",
  "NR",
  "1p36",
  "GENE1",
  "rs100-C",
  "0.26",
  "2E-11",
  "",
  "1.07",
  "[1.05-1.09]",
  "Example platform",
  "N",
];

const fixture = (layout = autoSql) =>
  singleRecordBigBed(columns, { standardColumns: 4, autoSql: layout });
const fetchRegion = (window = region) =>
  gwasModule.fetch({
    track: gwasModule.create({ base, config }),
    demand: {
      region: window,
      visibleRegion: window,
      width: 800,
      basePairDetail: false,
      assembly: hg38,
    },
    resources: createResources(),
  });

afterEach(() => vi.unstubAllGlobals());

it("validates the ordered GWAS schema and reads typed association fields", async () => {
  serveRanges(() => fixture());
  await expect(checkGwasFiles(config)).resolves.toEqual(config);
  await expect(fetchRegion()).resolves.toMatchObject({
    kind: "items",
    items: [
      {
        name: "rs100",
        start: 100,
        end: 200,
        pubMedID: 35173190,
        trait: "Example trait",
        riskAllele: "rs100-C",
        pValue: "2E-11",
      },
    ],
  });

  serveRanges(() => fixture(autoSql.replace("pValue;", "otherValue;")));
  await expect(checkGwasFiles(config)).rejects.toMatchObject({ code: "UNREADABLE" });
});

it("requests a closer view when detail is bounded and the file has no summary levels", async () => {
  serveRanges(() => fixture());
  await expect(fetchRegion({ ...region, end: 10_000_000 })).resolves.toEqual({ kind: "zoom-in" });
});

async function mount(display: GwasDisplay, featureDetails?: FeatureDetailsHost) {
  serveRanges(() => fixture());
  const data = await fetchRegion();
  if (data.kind !== "items") throw new Error("Expected GWAS associations");
  const first = data.items[0];
  const items = [
    first,
    { ...first, trait: "Another trait", pubMedID: 12345 },
    { ...first, name: "rs200", start: 300, end: 301 },
  ];
  return mountTrack({
    module: gwasModule,
    track: { base: { ...base, display }, config },
    data: { kind: "items", items },
    assembly: hg38,
    region,
    featureDetails,
    width: 950,
  });
}

it.each(["pack", "full", "squish", "dense"] as const)(
  "renders %s with distinct association rows",
  async (display) => {
    const view = await mount(display);
    const marks = view.content.querySelectorAll('[role="button"]');
    expect(marks).toHaveLength(3);
    expect(view.height).toBe({ pack: 28, full: 42, squish: 14, dense: 14 }[display]);
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/gwas.${display}.svg`,
    );
  },
);

it.each(["pack", "full", "squish", "dense"] as const)(
  "shows the empty viewport in %s even with associations in overscan",
  async (display) => {
    const view = await mount(display);
    await view.setView({ visibleRegion: { ...region, start: 201, end: 295 } });

    expect(view.container.textContent).toContain("No GWAS associations in view");
    expect(view.content.textContent).not.toContain("rs100");
    expect(view.content.querySelector('rect[fill="transparent"]')).toBeNull();

    await view.setView({ visibleRegion: { ...region, start: 199, end: 295 } });
    expect(view.container.textContent).not.toContain("No GWAS associations in view");
    expect(view.content.querySelector('[aria-label="rs100, Example trait"]')).not.toBeNull();
  },
);

it("accepts row limits above 250 through the track settings update", async () => {
  const view = await mount("pack");
  await view.update({ config: { maxRows: 300 } });
  expect(view.trackStore.getState().getTrack(base.id)?.config).toMatchObject({ maxRows: 300 });
});

it("shows the reported trait and publication for the selected association", async () => {
  const view = await mount("pack");
  const mark = view.content.querySelector('[aria-label="rs100, Example trait"]')!;
  expect(await view.hover(mark)).toContain("2E-11");
  await view.click(mark);
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.textContent).toContain("Example association study");
  expect(dialog?.querySelector('a[href$="/35173190"]')?.textContent).toContain("PubMed");
  expect(dialog?.querySelector('a[href$="/variants/rs100"]')?.textContent).toContain(
    "GWAS Catalog",
  );
});

it("shows the selected association in the host's container instead of a dialog", async () => {
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn();
  const view = await mount("pack", { onOpen, containers: new Map([[base.id, details]]) });
  expect(details.textContent).toBe("Select a feature in this track to see its details.");
  await view.click(view.content.querySelector('[aria-label="rs100, Example trait"]')!);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(base.id);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(details.querySelector("h2")?.textContent).toBe("rs100");
  expect(details.textContent).toContain("Example association study");
  expect(details.querySelector('a[href$="/35173190"]')?.textContent).toContain("PubMed");
});
