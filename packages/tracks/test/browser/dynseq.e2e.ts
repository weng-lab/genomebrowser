import { expect, file, listen, mount, moveTo, ready, region, settings, test } from "./host";

function dynseq() {
  return {
    type: "dynseq",
    base: { id: "seq", title: "Sequence" },
    config: { url: file("scores.bw"), twoBitUrl: file("reference.2bit") },
  } as const;
}

test("dragging the title text or its empty space pans the same genomic distance", async ({
  page,
}) => {
  const host = await mount(page, { region: region(190, 290), tracks: [dynseq()] });
  const title = page.getByText("Sequence (full)");
  const drag = async (offset: number, distance: number, interrupt?: string) => {
    await title.hover();
    const box = (await title.boundingBox())!;
    const x = box.x + box.width / 2 + offset;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + distance, y, { steps: 5 });
    if (interrupt) {
      await expect(title).toHaveCSS("cursor", "grabbing");
      await title.dispatchEvent(interrupt, { pointerId: 1 });
      await expect(title).toHaveCSS("cursor", "grab");
    }
    await page.mouse.up();
  };
  // 100 bases span the default 1,000 px plot.
  const current = () => host.evaluate(({ browser }) => browser.getState().region);
  for (const interrupt of ["pointercancel", "lostpointercapture"]) {
    await drag(-150, -50, interrupt);
    expect(await current()).toEqual(region(190, 290));
  }
  await drag(0, -50);
  await expect.poll(current).toEqual(region(195, 295));
  await drag(-150, 50);
  await expect.poll(current).toEqual(region(190, 290));
});

test("only visible bases are keyboard targets and report their signed score to the host", async ({
  page,
}) => {
  const host = await mount(page, { region: region(500, 510), tracks: [dynseq()] });
  const letters = page.locator('[data-track-id="seq"] g[transform*="scale("] + rect');
  await expect(letters.first()).toBeVisible();
  await expect(letters.first()).not.toHaveAttribute("tabindex");
  await letters.first().hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip.locator("text")).toHaveText(["T", "Position", "501", "Score", "-8.0000"]);
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();
  const events = await listen(host, "seq");
  await expect(page.getByRole("button", { name: /at chr1:/ })).toHaveCount(10);
  await expect(letters.nth(10)).toBeAttached();
  await expect(letters.nth(10)).not.toHaveAttribute("role");
  await expect(letters.nth(10)).not.toHaveAttribute("tabindex");
  const first = page.getByRole("button", { name: "T at chr1:501" });
  await expect(first).toHaveAttribute("tabindex", "0");
  await first.hover();
  await first.press("Enter");
  await page.mouse.move(0, 0);
  expect(await events.jsonValue()).toEqual(
    ["hover", "click", "leave"].map((action) => ({
      action,
      type: "dynseq",
      item: { base: "T", position: 500, score: -8 },
    })),
  );
});

test("Dynseq matches BigWig in signal mode and only fetches bases for readable letters", async ({
  page,
}) => {
  await page.clock.install();
  const reference: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(".2bit")) reference.push(req.url());
  });
  const seq = dynseq();
  const host = await mount(page, {
    sizing: "responsive",
    region: region(0, 12000),
    tracks: [
      seq,
      { type: "bigwig", base: { id: "signal", title: "Signal" }, config: { url: seq.config.url } },
    ],
  });
  const row = page.locator('[data-track-id="seq"]');
  const letters = row.locator('g[transform*="scale("] > path');
  const sameSignal = async () => {
    await ready(page, host);
    await expect(letters).toHaveCount(0);
    // Compare the two plots, including clamp indicators, without track controls or generated IDs.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const plot = (id: string) =>
            document.querySelector(
              `[data-track-id="${id}"] rect[fill="transparent"][pointer-events="none"]`,
            )?.parentElement;
          const seq = plot("seq");
          return Boolean(
            seq?.querySelector('path,rect[width="1"]') &&
            seq.innerHTML === plot("signal")?.innerHTML,
          );
        }),
      )
      .toBe(true);
  };
  await sameSignal();
  expect(reference).toEqual([]);
  await moveTo(host, 190, 290);
  await expect(letters.first()).toBeAttached();
  expect(reference).toContain(seq.config.twoBitUrl);
  const loaded = reference.length;
  const cell = row.locator('g[transform*="scale("] + rect').first();
  const plotWidth = Number(await row.getAttribute("data-track-width"));
  const margins = page.viewportSize()!.width - plotWidth;
  // Each cell spans one base. Offscreen outliers must not flatten the visible letters.
  expect((await cell.boundingBox())!.width).toBeCloseTo(plotWidth / 100, 1);
  expect((await letters.first().boundingBox())!.height).toBeCloseTo(80);
  await host.evaluate(({ tracks, browser }) => {
    for (const id of ["seq", "signal"])
      tracks
        .getState()
        .updateTrack(id, { config: { yRange: { min: -2, max: 2 }, fillWithZero: true } });
    browser.getState().setBasePairDetail({ maxVisibleBases: 50 });
  });
  await sameSignal();
  await host.evaluate(({ browser }) =>
    browser.getState().setBasePairDetail({ maxVisibleBases: 100 }),
  );
  await expect(letters.first()).toBeAttached();
  for (const [width, show] of [
    [700, true],
    [200, false],
    [700, false],
    [1000, true],
  ] as const) {
    await page.setViewportSize({ width: width + margins, height: 800 });
    await expect(row).toHaveAttribute("data-track-width", String(width));
    // The width changes before the debounced read starts.
    await page.clock.fastForward(1000);
    if (show) {
      await ready(page, host);
      await expect(letters.first()).toBeAttached();
    } else await sameSignal();
  }
  expect(reference).toHaveLength(loaded);
  const broken = file("broken.2bit");
  await host.evaluate(({ tracks }, url) => {
    for (const id of ["seq", "signal"])
      tracks.getState().updateTrack(id, { base: { display: "dense" } });
    tracks.getState().updateTrack("seq", { config: { twoBitUrl: url } });
  }, broken);
  await sameSignal();
  await moveTo(host, 0, 12000);
  await host.evaluate(({ tracks }) => {
    for (const id of ["seq", "signal"])
      tracks.getState().updateTrack(id, { base: { display: "full" } });
  });
  await sameSignal();
  expect(reference).not.toContain(broken);
  await settings(page, "Sequence");
  const panel = page.getByRole("dialog");
  for (const label of ["Y-axis range", "Fill missing values with zero", "Show clamp indicators"]) {
    await expect(panel.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(panel.getByRole("textbox", { name: "Scores BigWig URL" })).toHaveValue(
    seq.config.url,
  );
  await expect(panel.getByText(/Minimum pixels per base|Letters below/)).toHaveCount(0);
});
