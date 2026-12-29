import { expect, file, listen, mount, moveTo, region, settings, test } from "./host";

test("panning changes BigBed height to fit only the rows in view", async ({ page }) => {
  const host = await mount(page, {
    region: region(325, 375),
    trackWidth: 100,
    tracks: [
      {
        type: "bigbed",
        base: { id: "peaks", title: "Peaks", display: "squish", color: "#456789" },
        config: { url: file("packed.bb"), bedSchema: "bed4", rowHeight: 12 },
      },
    ],
  });
  // The adjacent intervals are already drawn offscreen. Only the middle interval is visible.
  await expect(page.locator('[clip-path] rect[fill="#456789"]')).toHaveCount(8);
  const height = () =>
    host.evaluate(({ tracks }) => tracks.getState().getTrack("peaks")?.base.height);
  expect(await height()).toBe(12);
  for (const [start, rows] of [
    [275, 3],
    [325, 1],
    [375, 4],
    [325, 1],
  ]) {
    await moveTo(host, start, start + 50);
    await expect.poll(height).toBe(rows * 12);
  }
});

for (const display of ["dense", "squish"] as const) {
  test(`${display} BigBed activates the visible interval when the host accepts clicks`, async ({
    page,
  }) => {
    const host = await mount(page, {
      region: region(0, 60),
      tracks: [
        {
          type: "bigbed",
          base: { id: "peaks", title: "Peaks", display, color: "#456789" },
          config: { url: file("peaks.bb"), bedSchema: "bed3" },
        },
      ],
    });
    // The first three intervals merge into one target in dense mode.
    const end = display === "dense" ? 40 : 20;
    const name = `chr1:11-${end}`;
    const first = page.locator('[clip-path] rect[fill="#456789"]').first();
    await expect(first).not.toHaveAttribute("tabindex");
    await expect(first).not.toHaveAttribute("role");
    await expect(first).not.toHaveCSS("cursor", "pointer");
    await first.hover();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip.locator("text")).toHaveText(["Location", name]);
    await page.mouse.move(0, 0);
    await expect(tooltip).toBeHidden();

    const events = await listen(host, "peaks");
    const feature = page.getByRole("button", { name });
    await expect(feature).toHaveAttribute("tabindex", "0");
    await expect(feature).toHaveCSS("cursor", "pointer");
    await feature.hover();
    await feature.click();
    await expect(tooltip).toBeHidden();
    await page.mouse.move(0, 0);
    expect(await events.jsonValue()).toMatchObject(
      ["hover", "click", "leave"].map((action) => ({
        action,
        type: "bigbed",
        item: region(10, end),
      })),
    );
    await moveTo(host, 41, 81);
    await expect(feature).toHaveCount(0);
    await expect(first).toBeAttached();
    await expect(page.getByRole("button", { name: /^chr1:/ })).toHaveCount(0);
    await expect(first).not.toHaveAttribute("tabindex");
  });
}

test("feature details show the selected peak unless the embedding app handles clicks", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(0, 60),
    detailsFor: "peaks",
    tracks: [
      {
        type: "bigbed",
        base: { id: "peaks", title: "Peaks", display: "squish" },
        config: { url: file("peaks.bb"), bedSchema: "bed6" },
      },
    ],
  });
  const details = page.getByRole("complementary");
  await page.getByRole("button", { name: "alpha" }).click();
  await expect(details.getByRole("heading")).toHaveText("alpha");
  await expect(details.locator("dt")).toHaveText(["Location", "Strand", "Score"]);
  await expect(details.locator("dd")).toHaveText(["chr1:11-20", "+", "100"]);
  await details.evaluate((el) => {
    el.setAttribute("hidden", "");
  });
  const events = await listen(host, "peaks");
  await page.getByRole("button", { name: "boundary" }).click();
  expect(await events.jsonValue()).toContainEqual(
    expect.objectContaining({
      action: "click",
      item: expect.objectContaining({ name: "boundary" }),
    }),
  );
  await expect(details).toBeHidden();
});

test("gene settings learn tags while open and dragging changes the transcript color", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(5000, 5120),
    tracks: [
      {
        type: "gene",
        base: { id: "genes", title: "Genes" },
        config: { url: file("genes.bb"), tagColors: [{ tag: "MANE_Select", color: "#112233" }] },
      },
    ],
  });
  await settings(page, "Genes");
  const add = page.getByRole("button", { name: "Add tag" });
  await moveTo(host, 90, 210);
  const genes = page.locator('[data-track-id="genes"]');
  await expect(genes.locator('rect[fill="#112233"]').first()).toBeAttached();
  await add.click();
  await page.getByRole("combobox", { name: "Transcript tag" }).last().press("ArrowDown");
  await page.getByRole("option", { name: "Ensembl_canonical" }).click();
  const first = page.getByTitle("Drag MANE_Select to reorder");
  const next = page.getByTitle("Drag Ensembl_canonical to reorder");
  await first.dragTo(next, { steps: 10 });
  await expect
    .poll(() =>
      host.evaluate(({ tracks }) => tracks.getState().getTrack("genes")?.config.tagColors),
    )
    .toEqual([
      { tag: "Ensembl_canonical", color: "#000000" },
      { tag: "MANE_Select", color: "#112233" },
    ]);
  await expect(genes.locator('rect[fill="#112233"]')).toHaveCount(0);
  await expect(genes.locator('rect[fill="#000000"]').first()).toBeAttached();
});
