import type { Page } from "@playwright/test";
import { expect, file, holdRequest, mount, plot, ready, region, settings, test } from "./host";

async function enter(page: Page, name: string, url: string) {
  const input = page.getByRole("textbox", { name, exact: true });
  await input.fill(url);
  await input.press("Enter");
}

for (const type of ["bigwig", "bigbed"] as const) {
  test(`${type} keeps its original data on a failed source check and plots the next valid file`, async ({
    page,
  }) => {
    const signal = type === "bigwig";
    const base = { id: "track", title: "Track" };
    const url = file(signal ? "scores.bw" : "peaks.bb");
    const replacement = file(signal ? "sparse.bw" : "packed.bb");
    const host = await mount(page, {
      region: region(0, 400),
      trackWidth: 400,
      tracks: [
        signal
          ? { type: "bigwig", base, config: { url } }
          : { type: "bigbed", base, config: { url, bedSchema: "bed4" } },
      ],
    });
    const { move, tooltip } = await plot(page, "track");
    await move(15);
    const original = signal ? ["Signal", "-4.50"] : ["alpha", "Location", "chr1:11-40"];
    await expect(tooltip.locator("text")).toHaveText(original);
    await settings(page, "Track");
    const source = () =>
      host.evaluate(({ tracks }) => tracks.getState().getTrack("track")?.config.url);
    await enter(page, "URL", file("broken.2bit"));
    await expect(page.getByText(/returned HTTP 404/)).toBeVisible();
    expect(await source()).toBe(url);
    const close = page.getByRole("button", { name: "Close settings" });
    await close.click();
    await move(15);
    await expect(tooltip.locator("text")).toHaveText(original);
    await settings(page, "Track");

    await enter(page, "URL", replacement);
    await expect.poll(source).toBe(replacement);
    await ready(page, host);
    await close.click();
    await move(signal ? 15 : 300);
    await expect(tooltip.locator("text")).toHaveText(
      signal ? ["Signal", "0.00"] : ["left", "Location", "chr1:291-310"],
    );
  });
}

test("a late MethylC source check preserves changes made after reopening settings", async ({
  page,
}) => {
  const empty = { cpg: { url: "" }, chg: { url: "" }, chh: { url: "" }, depth: { url: "" } };
  const host = await mount(page, {
    region: region(0, 100),
    tracks: [
      {
        type: "methylc",
        base: { id: "track", title: "MethylC" },
        config: { urls: { plusStrand: empty, minusStrand: empty } },
      },
    ],
  });
  const slow = file("scores.bw");
  const fast = file("sparse.bw");
  const urls = () =>
    host.evaluate(({ tracks }) => tracks.getState().getTrack("track")?.config.urls);
  await settings(page, "MethylC");
  const { started, release } = await holdRequest(page, slow);
  try {
    await enter(page, "Plus-strand CpG URL", slow);
    await started;
    await page.getByRole("button", { name: "Close settings" }).click();
    await settings(page, "MethylC");
    await enter(page, "Minus-strand Depth URL", fast);
    await expect
      .poll(urls)
      .toMatchObject({ plusStrand: { cpg: { url: "" } }, minusStrand: { depth: { url: fast } } });
    await ready(page, host);
  } finally {
    release();
  }
  await expect
    .poll(urls)
    .toMatchObject({ plusStrand: { cpg: { url: slow } }, minusStrand: { depth: { url: fast } } });
});
