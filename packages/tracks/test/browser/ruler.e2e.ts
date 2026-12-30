import { expect, file, holdRequest, mount, moveTo, region, settings, test } from "./host";

for (const [start, end] of [
  [53_370_000, 53_380_000],
  [40_000_000, 60_000_000],
]) {
  test(`zoom from ${end - start} bases keeps the ruler bounded while the reference is unavailable`, async ({
    page,
  }) => {
    const sequenceUrl = file("broken.2bit");
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url() === sequenceUrl) requests.push(request.url());
    });
    const host = await mount(page, {
      assembly: { id: "test", chromosomes: { chr12: 133_275_309 } },
      region: { chromosome: "chr12", start, end },
      tracks: [{ type: "ruler", base: { id: "ruler", title: "Ruler" }, config: { sequenceUrl } }],
    });
    const ticks = page.locator('[aria-label="Genomic ruler"] text');
    await expect(ticks.first()).toBeAttached();
    expect(requests).toHaveLength(0);
    const { started, release } = await holdRequest(page, sequenceUrl);
    const target = { chromosome: "chr12", start: 53_375_000, end: 53_375_050 };
    try {
      await host.evaluate(({ browser }, target) => browser.getState().setRegion(target), target);
      await started;
      expect(requests).toHaveLength(1);
      await expect(ticks).toHaveCount(0);
      expect(await page.locator("svg *").count()).toBeLessThan(250);
    } finally {
      release();
    }
    await expect(ticks.first()).toBeAttached();
    const labels = (await ticks.allTextContents()).map((text) => Number(text.replaceAll(",", "")));
    expect(labels.length).toBeLessThan(30);
    expect(Math.min(...labels)).toBeGreaterThan(target.start - 50);
    expect(Math.min(...labels)).toBeLessThanOrEqual(target.start);
    expect(Math.max(...labels)).toBeGreaterThan(target.end);
    expect(Math.max(...labels)).toBeLessThanOrEqual(target.end + 50);
    expect(await page.locator("svg *").count()).toBeLessThan(250);
  });
}

for (const end of ["release", "Escape", "pointercancel", "blur"]) {
  test(`a ruler drag selects across the whole browser, ending with ${end}`, async ({ page }) => {
    const initial = region(100, 1100);
    const host = await mount(page, {
      region: initial,
      trackWidth: 1000,
      tracks: [
        { type: "ruler", base: { id: "ruler", title: "Ruler" }, config: {} },
        {
          type: "bigwig",
          base: { id: "signal", title: "Signal" },
          config: { url: file("scores.bw") },
        },
      ],
    });
    const axis = page.locator("[data-ruler-zoom-area]");
    await axis.hover({ position: { x: 100, y: 10 } });
    const box = (await axis.boundingBox())!;
    const mode = () => host.evaluate(({ browser }) => browser.getState().selectionMode);
    expect(await mode()).toBe("pan");
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 10, { steps: 4 });
    const selection = page.locator("[data-region-selection]");
    await expect(selection).toBeVisible();
    await expect(page.locator("[clip-path] [data-region-selection]")).toHaveCount(0);
    const fullHeight = await axis.evaluate(
      (node) => node.closest("svg")!.getBoundingClientRect().height,
    );
    expect(await selection.evaluate((node) => node.getBoundingClientRect().height)).toBe(
      fullHeight,
    );
    await expect(page.locator("[data-selection-overlay]")).toBeAttached();
    expect(await mode()).toBe("zoom");
    if (end === "Escape") await page.keyboard.press("Escape");
    if (end === "pointercancel")
      await page.dispatchEvent("body", "pointercancel", { pointerId: 1 });
    if (end === "blur") await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    if (end !== "release") await expect(selection).toHaveCount(0);
    await page.mouse.up();
    await expect(selection).toHaveCount(0);
    expect(await mode()).toBe("zoom");
    expect(await host.evaluate(({ browser }) => browser.getState().region)).toEqual(
      end === "release" ? region(200, 400) : initial,
    );
  });
}

test("ruler hover follows one base and clears without touching saved highlights", async ({
  page,
}) => {
  const saved = { id: "saved", region: region(90, 110), color: "#ff0000" };
  const host = await mount(page, {
    region: region(100, 200),
    highlights: [saved],
    tracks: ["one", "two"].map((id) => ({
      type: "ruler",
      base: { id, title: id },
      config: {
        sequenceUrl: file("reference.2bit"),
        sequenceHighlightColor: id === "one" ? "#ff8800" : "#0088ff",
      },
    })),
  });
  const highlights = () => host.evaluate(({ browser }) => browser.getState().highlights);
  const base = (id: string, label: string) =>
    page.locator(`[data-track-id="${id}"] [aria-label="${label}"]`);
  const first = base("one", "chr1:101 T");
  await first.hover();
  expect(await highlights()).toMatchObject([saved, { color: "#ff8800", region: region(100, 101) }]);
  await host.evaluate(({ tracks }) =>
    tracks.getState().updateTrack("one", { config: { sequenceHighlightColor: "#00aa88" } }),
  );
  await expect.poll(highlights).toEqual([saved]);
  await base("one", "chr1:102 C").hover();
  expect(await highlights()).toMatchObject([saved, { color: "#00aa88", region: region(101, 102) }]);
  // Keep the mouse on the first ruler while a second pointer enters the other one.
  const other = base("two", "chr1:103 A");
  const pen = { pointerType: "pen", pointerId: 2 };
  await other.dispatchEvent("pointerover", pen);
  expect(await highlights()).toMatchObject([
    saved,
    { region: region(101, 102) },
    { region: region(102, 103) },
  ]);
  await page.mouse.move(0, 0);
  expect(await highlights()).toMatchObject([saved, { color: "#0088ff", region: region(102, 103) }]);
  await other.dispatchEvent("pointermove", { ...pen, buttons: 1 });
  expect(await highlights()).toEqual([saved]);
  await other.hover();
  expect(await highlights()).toMatchObject([saved, { color: "#0088ff", region: region(102, 103) }]);
  await page.mouse.down();
  expect(await highlights()).toEqual([saved]);
  await page.mouse.up();
  await first.hover();
  expect(await highlights()).toHaveLength(2);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(await highlights()).toEqual([saved]);
  // Keep the mouse outside the plot so panning cannot put a new base under it.
  await page.mouse.move(0, 0);
  await base("one", "chr1:104 G").dispatchEvent("pointerover", pen);
  expect(await highlights()).toMatchObject([saved, { region: region(103, 104) }]);
  await moveTo(host, 101, 201);
  await expect.poll(highlights).toEqual([saved]);
  await base("two", "chr1:105 T").hover();
  expect(await highlights()).toHaveLength(2);
  await host.evaluate(({ tracks }) => tracks.getState().removeTrack("two"));
  await expect.poll(highlights).toEqual([saved]);
  expect(await host.evaluate(({ browser }) => browser.getState().selectionMode)).toBe("pan");
});

test("moving over the ruler respects the current tool and any covering dialog", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(100, 200),
    tracks: [
      {
        type: "ruler",
        base: { id: "ruler", title: "Ruler" },
        config: { sequenceUrl: file("reference.2bit") },
      },
    ],
  });
  const axis = page.locator("[data-ruler-zoom-area]");
  await expect(axis).toHaveAttribute("height", "22");
  await axis.hover();
  const box = (await axis.boundingBox())!;
  for (const mode of ["zoom", "highlight", "pan"] as const) {
    await host.evaluate(({ browser }, mode) => browser.getState().setSelectionMode(mode), mode);
    await page.mouse.move(box.x + 50, box.y + 10);
    await page.mouse.move(0, 0);
    expect(await host.evaluate(({ browser }) => browser.getState().selectionMode)).toBe(mode);
  }
  await settings(page, "Ruler");
  await page.mouse.move(box.x + 15, box.y + 32);
  expect(await host.evaluate(({ browser }) => browser.getState().highlights)).toEqual([]);
  expect(await host.evaluate(({ browser }) => browser.getState().selectionMode)).toBe("pan");
});
