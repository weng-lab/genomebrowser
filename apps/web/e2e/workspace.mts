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
  context: async ({ context }, run) => {
    const errors: string[] = [];
    context.on("weberror", (error) => errors.push(error.error().stack ?? error.error().message));
    context.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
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
