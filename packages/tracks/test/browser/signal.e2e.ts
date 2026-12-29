import { expect, file, listen, mount, plot, region, test } from "./host";

test("BigWig and MethylC hover use the base under the pointer at a cell boundary", async ({
  page,
}) => {
  const url = file("sparse.bw");
  const gap = { url: file("scores.bw") };
  const empty = { cpg: gap, chg: gap, chh: gap, depth: gap };
  await mount(page, {
    region: region(150, 154),
    trackWidth: 40,
    tracks: [
      { type: "bigwig", base: { id: "signal", title: "Signal" }, config: { url } },
      {
        type: "methylc",
        base: { id: "methyl", title: "MethylC" },
        config: {
          urls: { plusStrand: { ...empty, cpg: { url } }, minusStrand: empty },
        },
      },
    ],
  });
  // MouseEvent.clientX is integral. Scale the SVG so pixel 48 lands at track x=9.6,
  // just inside the first base. Rounding instead of flooring would report the next base.
  await page.locator("#root").evaluate((root) => {
    root.style.transformOrigin = "left";
    root.style.transform = "scaleX(5)";
  });
  for (const id of ["signal", "methyl"]) {
    const { move, guideX, tooltip } = await plot(page, id);
    await move(48);
    await expect(tooltip.locator("text")).toHaveText(
      id === "signal"
        ? ["Signal", "1.00"]
        : [
            "Plus CpG",
            "1.00",
            "Plus CHG",
            "No data",
            "Plus CHH",
            "No data",
            "Plus depth",
            "No data",
            "Minus CpG",
            "No data",
            "Minus CHG",
            "No data",
            "Minus CHH",
            "No data",
            "Minus depth",
            "No data",
          ],
    );
    expect(await guideX()).toBeCloseTo(45);
    await move(50);
    await expect(tooltip).toContainText("2.00");
    await move(195);
    await expect(tooltip).toContainText("4.00");
  }
});

for (const layered of [false, true]) {
  test(`${layered ? "Layered BigWig" : "BigWig"} distinguishes a measured zero from a gap and leaves the point once`, async ({
    page,
  }) => {
    const signal = layered
      ? {
          assembly: "hg38",
          primary: { id: "blood", label: "Peripheral blood mononuclear cells", color: "#2266aa" },
        }
      : undefined;
    const host = await mount(page, {
      region: region(0, 100),
      trackWidth: 100,
      assembly: { id: "hg38", chromosomes: { chr1: 12000 } },
      tracks: [
        {
          type: "bigwig",
          base: { id: "signal", title: "Signal" },
          config: { url: file("sparse.bw"), signal },
        },
      ],
    });
    const events = await listen(host, "signal");
    const { move, tooltip, guide, guideX } = await plot(page, "signal");
    await move(12);
    await expect(tooltip.getByText(layered ? "0" : "0.00", { exact: true })).toBeVisible();
    if (layered) {
      // Long source names must leave space for one aligned value column.
      const columns = await tooltip.locator("[data-tooltip-label]").evaluateAll((labels) =>
        labels.map((label) => ({
          end: label.getBoundingClientRect().right,
          value: label.nextElementSibling!.getBoundingClientRect().left,
        })),
      );
      expect(columns).toHaveLength(2);
      expect(columns[0].value).toBe(columns[1].value);
      expect(columns[0].value).toBeGreaterThan(Math.max(...columns.map((c) => c.end)));
    }
    await move(12, -1);
    await move(25);
    await expect(tooltip).toContainText("No data");
    await move(35);
    await expect.poll(guideX).toBeCloseTo(35);
    await page.mouse.move(0, 0);
    await expect(tooltip).toBeHidden();
    await expect(guide).toHaveCount(0);
    expect(await events.jsonValue()).toMatchObject(
      ["hover", "leave"].map((action) => ({
        action,
        type: "bigwig",
        item: { x: 12, min: 0, max: 0 },
      })),
    );
  });
}

test("filling gaps turns an empty BigWig tooltip into a zero", async ({ page }) => {
  const host = await mount(page, {
    region: region(1000, 1100),
    tracks: [
      {
        type: "bigwig",
        base: { id: "signal", title: "Signal" },
        config: { url: file("sparse.bw") },
      },
    ],
  });
  const events = await listen(host, "signal");
  const { move, tooltip } = await plot(page, "signal");
  await move(100);
  await expect(tooltip.locator("text")).toHaveText(["Signal", "No data"]);
  expect(await events.jsonValue()).toEqual([]);
  await host.evaluate(({ tracks }) =>
    tracks.getState().updateTrack("signal", { config: { fillWithZero: true } }),
  );
  await move(101);
  await expect(tooltip.locator("text")).toHaveText(["Signal", "0.00"]);
});

test("CAVE shows missing channels in the tooltip but only reports populated channels to the host", async ({
  page,
}) => {
  // CAVE derives the URLs from the assay. Serve each range from the corresponding local BigWig.
  await page.route("https://users.wenglab.org/**/GABA_*.bw", async (route) => {
    const url = file(route.request().url().includes("_hmC_") ? "scores.bw" : "sparse.bw");
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  const host = await mount(page, {
    region: region(200, 300),
    trackWidth: 100,
    tracks: [
      {
        type: "cave",
        base: { id: "cave", title: "CAVE" },
        config: { neurotransmitter: "GABA", age: "Adulthood" },
      },
    ],
  });
  const events = await listen(host, "cave");
  const { move, tooltip, guideX } = await plot(page, "cave");
  await move(80);
  await expect(tooltip.locator("text")).toHaveText(["hmC", "No data", "OXBS", "No data"]);
  expect(await guideX()).toBeCloseTo(80);
  expect(await events.jsonValue()).toEqual([]);
  await move(25);
  await expect(tooltip.locator("text")).toHaveText(["hmC", "0.50", "OXBS", "No data"]);
  await move(80);
  await expect(tooltip.locator("text")).toHaveText(["hmC", "No data", "OXBS", "No data"]);
  expect(await events.jsonValue()).toMatchObject(
    ["hover", "leave"].map((action) => ({
      action,
      type: "cave",
      item: { top: { min: 0.5, max: 0.5 }, bottom: undefined },
    })),
  );
});
