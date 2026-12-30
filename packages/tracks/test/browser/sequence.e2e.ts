import { expect, file, mount, moveTo, region, settings, test } from "./host";

function sequenceTracks() {
  const sequenceUrl = file("reference.2bit");
  return [
    { type: "ruler", base: { id: "ruler", title: "Ruler" }, config: { sequenceUrl } },
    {
      type: "bam",
      base: { id: "bam", title: "Reads", display: "pack" },
      config: { url: file("reads.bam"), indexUrl: file("reads.bam.bai"), sequenceUrl },
    },
    {
      type: "dynseq",
      base: { id: "scores", title: "Scores" },
      config: { url: file("scores.bw"), twoBitUrl: sequenceUrl },
    },
  ] as const;
}

test("the ruler, reads and signal switch to letters together and reuse their reference", async ({
  page,
}) => {
  await page.clock.install();
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(".2bit")) requests.push(req.url());
  });
  const host = await mount(page, { region: region(110, 211), tracks: sequenceTracks() });
  const bases = page.locator('[data-track-id="ruler"] [aria-label="chr1:201 T"]');
  const reads = page.locator('[data-bam-display] [data-bases="M"]').first();
  const scores = page.locator('[data-track-id="scores"] g[transform*="scale("] > path').first();
  const letters = async (visible: boolean) => {
    for (const item of [bases, reads, scores]) await expect(item).toBeVisible({ visible });
    await expect
      .poll(() => host.evaluate(({ tracks }) => tracks.getState().getTrack("ruler")?.base.height))
      .toBe(visible ? 48 : 22);
  };
  await expect(page.locator("[data-bam-read]")).toHaveCount(3);
  await letters(false);
  await expect(page.getByText(/Zoom in/)).toHaveCount(0);
  expect(requests).toEqual([]);
  await moveTo(host, 110, 210);
  await letters(true);
  const loaded = requests.length;
  expect(loaded).toBeGreaterThan(0);

  // A narrower plot keeps visible letters down to six pixels, but needs eight to restore them.
  for (const [width, visible] of [
    [700, true],
    [599, false],
    [700, false],
    [800, true],
  ] as const) {
    await host.evaluate(({ browser }, width) => browser.getState().setTrackWidth(width), width);
    await expect(page.locator('[data-track-id="ruler"]')).toHaveAttribute(
      "data-track-width",
      String(width),
    );
    await letters(visible);
    // Let the resize debounce trigger any queued fetch without a real-time sleep.
    await page.clock.fastForward(1000);
    await letters(visible);
  }
  await settings(page, "Ruler");
  const mask = page.getByRole("switch", { name: "Distinguish masked bases" });
  await mask.check();
  await expect(page.locator('[aria-label="chr1:201 t"]')).toBeAttached();
  await mask.uncheck();
  await expect(bases).toBeAttached();
  await page.getByRole("button", { name: "Close settings" }).click();

  await host.evaluate(({ browser }) =>
    browser.getState().setBasePairDetail({ maxVisibleBases: 99 }),
  );
  await letters(false);
  await host.evaluate(({ browser }) =>
    browser.getState().setBasePairDetail({ maxVisibleBases: 100 }),
  );
  await letters(true);
  expect(requests).toHaveLength(loaded);
  await host.evaluate(({ tracks }) => {
    tracks.getState().updateTrack("scores", { base: { display: "dense" } });
    tracks.getState().updateTrack("bam", { base: { display: "squish" } });
  });
  await expect(reads).not.toBeAttached();
  await expect(scores).not.toBeAttached();
  await expect(bases).toBeVisible();
  await moveTo(host, 110, 211);
  await letters(false);
});

test("one letter zoom preference applies to all three settings panels", async ({ page }) => {
  const host = await mount(page, { region: region(1000, 1240), tracks: sequenceTracks() });
  const slider = page.getByRole("slider", { name: "Sequence letter zoom" });
  const close = page.getByRole("button", { name: "Close settings" });
  await settings(page, "Ruler");
  await expect(slider).toHaveAttribute("max", "125");
  await slider.press("ArrowLeft");
  await close.click();
  await settings(page, "Reads");
  await expect(slider).toHaveValue("99");
  await slider.press("End");
  await close.click();
  await settings(page, "Scores");
  await expect(slider).toHaveValue("125");
  await slider.press("ArrowLeft");
  expect(
    await host.evaluate(({ browser }) => browser.getState().basePairDetail.maxVisibleBases),
  ).toBe(124);
  await slider.press("End");
  await page.getByRole("button", { name: "Show letters · 125 bp" }).click();
  await expect(page.getByRole("button", { name: /Letter view enabled/ })).toBeDisabled();
  const span = await host.evaluate(({ browser }) => browser.getState().region);
  expect(span.end - span.start).toBe(125);
});

test("a narrow plot offers a readable span without overwriting the preference", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(1000, 1240),
    trackWidth: 400,
    tracks: sequenceTracks(),
  });
  await settings(page, "Reads");
  const slider = page.getByRole("slider", { name: "Sequence letter zoom" });
  await expect(slider).toHaveValue("50");
  await expect(slider).toHaveAttribute("max", "50");
  await page.getByRole("button", { name: "Show letters · 50 bp" }).click();
  await expect(page.getByRole("button", { name: /Letter view enabled/ })).toBeDisabled();
  expect(await host.evaluate(({ browser }) => browser.getState().region)).toEqual(
    region(1095, 1145),
  );
  expect(
    await host.evaluate(({ browser }) => browser.getState().basePairDetail.maxVisibleBases),
  ).toBe(100);
});

test("the zoom action explains missing reference and display requirements", async ({ page }) => {
  const [ruler, reads, scores] = sequenceTracks();
  const host = await mount(page, {
    region: region(1000, 1240),
    tracks: [
      { ...ruler, config: {} },
      { ...reads, base: { ...reads.base, display: "squish" } },
      { ...scores, base: { ...scores.base, display: "dense" } },
    ],
  });
  const show = page.getByRole("button", { name: /Show letters/ });
  for (const [title, reason] of [
    ["Ruler", "Add a reference 2bit URL below"],
    ["Reads", "Choose Pack or Full display above"],
    ["Scores", "Choose Full display above"],
  ]) {
    await settings(page, title);
    await expect(page.getByText(reason)).toBeVisible();
    await expect(show).toHaveCount(0);
    if (title !== "Scores") await page.getByRole("button", { name: "Close settings" }).click();
  }
  await expect(page.getByRole("slider", { name: "Sequence letter zoom" })).toBeVisible();
  await host.evaluate(({ tracks }) =>
    tracks.getState().updateTrack("scores", { base: { display: "full" } }),
  );
  await expect(page.getByText("Choose Full display above")).toHaveCount(0);
  await expect(show).toHaveText("Show letters · 100 bp");
});
