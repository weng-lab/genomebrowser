import { expect, test as base, type Page } from "@playwright/test";
import { sessionCookies } from "../test/testClerk.mts";
import { offline } from "./offline.mts";

export { expect };

export const test = base.extend({
  baseURL: process.env.GB_E2E_ORIGIN,
  storageState: async ({ baseURL }, run) => {
    const cookies = sessionCookies(
      `user_${crypto.randomUUID()}`,
      process.env.GB_E2E_SIGNING_KEY!,
      baseURL!,
    );
    await run({ cookies, origins: [] });
  },
  context: async ({ context }, run, info) => {
    const errors: string[] = [];
    context.on("weberror", (error) => errors.push(error.error().stack ?? error.error().message));
    context.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      // The Premium grid logs this in development without a local license.
      if (text.includes("MUI X: Missing license key.") && text.includes("@mui/x-data-grid-premium"))
        return;
      // Chromium also logs expected HTTP denials as console errors. Scope each to
      // the journey that exercises it and the endpoint that issued it.
      const url = message.location().url;
      if (
        info.tags.includes("@sign-out") &&
        text.endsWith("401 (Unauthorized)") &&
        /\/api\/(account\/settings|sessions(?:\/[^/]+)?)$/.test(url)
      )
        return;
      if (
        info.tags.includes("@multi-tab") &&
        text.endsWith("409 (Conflict)") &&
        /\/api\/sessions\/[^/]+\/commands\?tab=/.test(url)
      )
        return;
      if (
        info.tags.includes("@oversized-save") &&
        text.endsWith("400 (Bad Request)") &&
        /\/api\/sessions\/[^/]+$/.test(url)
      )
        return;
      if (
        info.tags.includes("@collection-retry") &&
        text.endsWith("503 (Service Unavailable)") &&
        /\/api\/collections\/[^/]+\/tracks$/.test(url)
      )
        return;
      errors.push(text);
    });
    await offline(context);
    await run(context);
    expect(errors).toEqual([]);
  },
});

export async function createSession(page: Page, name: string) {
  await page.goto("/browser");
  await page.getByRole("button", { name: "Session menu" }).click();
  await page.getByRole("button", { name: "New session", exact: true }).click();
  await page.getByRole("textbox", { name: "Session name" }).fill(name);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/browser\/.+/);
  await expect(page.getByText("All changes saved")).toBeVisible();
}

/** Picking a suggestion navigates immediately. */
export async function goToRegion(page: Page, coordinates: string) {
  const region = page.getByRole("group", { name: "Region", exact: true });
  await region.getByRole("button", { name: /^Edit region/ }).click();
  await region.getByRole("combobox").fill(coordinates);
  await page.getByRole("option").filter({ hasText: coordinates }).click();
  await expect(region.getByRole("button", { name: `Edit region ${coordinates}` })).toBeVisible();
}

/** Save a settled state for visual review. The assertions own the test result. */
export async function captureJourney(page: Page, name: string) {
  const timeout = 3_000;
  const deadline = Date.now() + timeout;
  try {
    await page
      .locator('[role="progressbar"], svg animateTransform[type="rotate"]')
      .first()
      .waitFor({ state: "detached", timeout });
    await page.screenshot({
      path: test.info().outputPath(`journey-${name}.png`),
      animations: "disabled",
      timeout: Math.max(1, deadline - Date.now()),
    });
  } catch {
    console.warn(`Skipped visual review image for ${name}.`);
  }
}
