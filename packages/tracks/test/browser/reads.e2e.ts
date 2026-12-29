import { expect, file, listen, mount, region, test } from "./host";

test("the host receives the selected BAM read and the track fits each display", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(100, 220),
    tracks: [
      {
        type: "bam",
        base: { id: "bam", title: "Reads", display: "full" },
        config: { url: file("reads.bam"), indexUrl: file("reads.bam.bai") },
      },
    ],
  });
  const events = await listen(host, "bam");
  const height = () =>
    host.evaluate(({ tracks }) => tracks.getState().getTrack("bam")?.base.height);
  await expect(page.locator("[data-bam-read]")).toHaveCount(3);
  const first = page.locator('[data-bam-read="read0"]');
  await first.hover();
  await expect(page.getByRole("tooltip")).toContainText("chr1:101-130");
  await first.click();
  const click = (await events.jsonValue()).find((e) => e.action === "click");
  expect(click).toMatchObject({
    type: "bam",
    item: {
      readName: "read0",
      ...region(100, 130),
      mappingQuality: 60,
      flags: 0,
      strand: "+",
      sequence: "A".repeat(30),
      phredQualities: Array(30).fill(30),
      cigar: [{ op: "M", length: 30, sequenceOffset: 0, referenceOffset: 0 }],
      mate: null,
      templateLength: 0,
    },
  });
  // Coverage and its gap take 64 px. Two of the three reads overlap.
  for (const [display, rows] of [
    ["dense", 14],
    ["squish", 14],
    ["pack", 28],
    ["full", 42],
  ] as const) {
    await host.evaluate(
      ({ tracks }, display) => tracks.getState().updateTrack("bam", { base: { display } }),
      display,
    );
    await expect(page.locator("[data-bam-display]")).toHaveAttribute("data-bam-display", display);
    await expect.poll(height).toBe(64 + rows);
  }
  await host.evaluate(({ tracks }) =>
    tracks.getState().updateTrack("bam", { config: { alignments: { rowHeight: 16 } } }),
  );
  await expect.poll(height).toBe(64 + 48);
  await host.evaluate(({ tracks }) =>
    tracks
      .getState()
      .updateTrack("bam", { config: { coverage: { show: false }, junctions: { show: true } } }),
  );
  await expect(page.locator('[data-bam-section="coverage"]')).toHaveCount(0);
  await expect(page.locator('[data-bam-section="junctions"]')).toBeAttached();
  await expect.poll(height).toBe(100 + 4 + 48);
});

test("filtering a hovered splice junction clears its tooltip and keeps the other strand", async ({
  page,
}) => {
  const host = await mount(page, {
    region: region(1000, 1500),
    tracks: [
      {
        type: "bam",
        base: { id: "bam", title: "Reads", display: "pack" },
        config: {
          url: file("reads.bam"),
          indexUrl: file("reads.bam.bai"),
          junctions: { show: true, showCounts: false },
        },
      },
    ],
  });
  const junction = page.locator('[data-junction-group="1130-1170"]');
  const tooltip = page.getByRole("tooltip");
  const hoverArc = async (strand: "+" | "-") => {
    const arc = junction.locator(`[data-strand="${strand}"]`);
    // The curve peaks at the top center of its box. The center is empty.
    const [x, y] = await arc.evaluate((node) => {
      const { left, top, width } = node.getBoundingClientRect();
      return [left + width / 2, top];
    });
    await page.mouse.move(x, y);
  };
  await hoverArc("-");
  await expect(tooltip).toContainText("- (reverse)");
  await expect(tooltip).toContainText(/1 alignment/);

  // Keep the pointer still while the host filters out the reverse strand.
  await host.evaluate(({ tracks }) =>
    tracks.getState().updateTrack("bam", {
      config: { junctions: { show: true, showCounts: false, minimumSupport: 2 } },
    }),
  );
  await expect(junction.locator('[data-strand="-"]')).toHaveCount(0);
  await expect(junction.locator('[data-strand="+"]')).toBeVisible();
  await expect(tooltip).toBeHidden();
  await hoverArc("+");
  await expect(tooltip).toContainText("+ (forward)");
  await expect(tooltip).toContainText("2 alignments");
});
