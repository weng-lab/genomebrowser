import { expect, test as base, type Page } from "@playwright/test";

export { expect };

export const test = base.extend({
  page: async ({ page }, run) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // All genomic data is local. A test for a hosted dataset can register a more specific route.
    await page.route(
      (url) => url.origin !== process.env.TRACKS_ORIGIN,
      (route) => {
        errors.push("Unexpected request to " + route.request().url());
        return route.abort();
      },
    );
    await page.goto("/?test");
    await run(page);
    expect(errors).toEqual([]);
  },
});

export function file(path: string) {
  return new URL(path, process.env.TRACKS_ORIGIN).href;
}

export function region(start: number, end: number) {
  return { chromosome: "chr1", start, end };
}

export async function mount(page: Page, options: Parameters<Window["mount"]>[0]) {
  const host = await page.evaluateHandle((input) => window.mount(input), options);
  await expect(page.locator("[data-track-id]")).toHaveCount(options.tracks.length);
  await ready(page, host);
  return host;
}

/** Call after the triggering change. The store starts reads synchronously, before React draws the shield. */
export async function ready(page: Page, host: Host) {
  await expect.poll(() => host.evaluate(({ browser }) => browser.getState().isLoading)).toBe(false);
  await expect(page.locator('[aria-label="Genome browser is updating track data"]')).toHaveCount(0);
  await expect(page.getByText(/^Error —/)).toHaveCount(0);
}

/** Let the caller decide when the first range request reaches the fixture server. */
export async function holdRequest(page: Page, url: string) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    url,
    async (route) => {
      await held;
      await route.continue();
    },
    { times: 1 },
  );
  return { started: page.waitForRequest(url), release };
}

export async function settings(page: Page, title: string) {
  const name = "Actions for track " + title;
  const actions = page.getByRole("button", { name, exact: true });
  const button = page.getByRole("button", { name: "Settings for " + title, exact: true });
  // The row can switch between compact and inline controls while data loads.
  await actions.or(button).click();
  const menu = page.getByRole("dialog", { name, exact: true });
  const close = page.getByRole("button", { name: "Close settings", exact: true });
  await expect(menu.or(close)).toBeVisible();
  if (await menu.isVisible()) await button.click();
  await expect(close).toBeVisible();
}

export type Host = Awaited<ReturnType<typeof mount>>;

export async function moveTo(host: Host, start: number, end: number) {
  const result = await host.evaluate(
    ({ browser }, target) => browser.getState().setRegion(target),
    region(start, end),
  );
  expect(result).toMatchObject({ ok: true, region: region(start, end) });
}

/** Attach an embedding application's callbacks to an already rendered track. */
export function listen(host: Host, id: string) {
  return host.evaluateHandle(({ tracks }, id) => {
    const events: { action: string; item: unknown; type: string }[] = [];
    const record = (action: string) => (item: unknown, track: { type: string }) => {
      events.push({ action, item, type: track.type });
    };
    const result = tracks.getState().updateTrack(id, {
      interaction: { onClick: record("click"), onHover: record("hover"), onLeave: record("leave") },
    });
    if (!result.ok) throw new Error(result.error);
    return events;
  }, id);
}

/** Aim relative to the clipped plot. Its underlying hit target also covers offscreen data. */
export async function plot(page: Page, id: string) {
  const row = page.locator(`[data-track-id="${id}"]`);
  const bounds = (await row.locator(':scope > rect[fill="transparent"]').boundingBox())!;
  const guide = row.locator('line[stroke="#000000"]');
  return {
    move: (x: number, dy = 0) => page.mouse.move(bounds.x + x, bounds.y + bounds.height - 6 + dy),
    guide,
    guideX: async () =>
      (await guide.evaluate((line) => line.getBoundingClientRect().left)) - bounds.x,
    tooltip: page.getByRole("tooltip"),
  };
}
