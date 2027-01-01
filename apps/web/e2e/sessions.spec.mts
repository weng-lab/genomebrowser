import { captureJourney, createSession, expect, test } from "./workspace.mts";

test(
  "an edit reaches a second tab, whose own edits survive reopening",
  { tag: "@multi-tab" },
  async ({ page, context }) => {
    await createSession(page, "Atlas");
    const peer = await context.newPage();
    await peer.goto(page.url());
    await expect(peer.getByRole("heading", { name: "Atlas" })).toBeVisible();

    await page.getByRole("button", { name: "Atlas", exact: true }).click();
    await page.getByRole("textbox", { name: "Session name" }).fill("Enhancers");
    await page.getByRole("textbox", { name: "Session name" }).press("Enter");
    await expect(peer.getByRole("heading", { name: "Enhancers" })).toBeVisible();

    await peer.getByRole("button", { name: "Add region", exact: true }).click();
    await peer.getByRole("textbox", { name: "Region name" }).fill("My locus");
    await peer.getByRole("button", { name: "Add current region" }).click();
    const bookmark = page.getByRole("button", { name: /^My locus chr12:/ });
    await expect(bookmark).toBeVisible();
    await peer.close();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Enhancers" })).toBeVisible();
    await expect(bookmark).toBeVisible();
  },
);

test("a copy can be deleted and restored without changing the original", async ({ page }) => {
  await createSession(page, "Reference");
  const original = page.url();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  const actions = page.getByRole("button", { name: "Actions for session Reference" });
  await actions.click();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
  await actions.press("Enter");
  await page.getByRole("menuitem", { name: "Save a copy" }).click();
  await expect(page.getByRole("heading", { name: "Copy of Reference" })).toBeVisible();
  await expect(page).not.toHaveURL(original);
  const copy = page.url();

  await page.getByRole("button", { name: "Actions for session Copy of Reference" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: /^Copy of Reference / })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(copy);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Copy of Reference" })).toBeVisible();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  const reference = page.getByRole("link", { name: /^Reference hg38/ });
  await expect(reference).toBeVisible();
  await captureJourney(page, "restored-session");
  await reference.click();
  await expect(page).toHaveURL(original);
  await expect(page.getByRole("heading", { name: "Reference", exact: true })).toBeVisible();
});

test(
  "signing out closes the workspace and revokes access to the saved URL",
  { tag: "@sign-out" },
  async ({ page }) => {
    await createSession(page, "Private notes");
    const saved = page.url();
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    await page.goto(saved);
    await expect(page.getByText("Sign in to open and save sessions.")).toBeVisible();
    await expect(page.getByText("Private notes")).toHaveCount(0);
    const id = new URL(saved).pathname.split("/").pop();
    expect((await page.request.get(`/api/sessions/${id}`)).status()).toBe(401);
  },
);

test(
  "a save warning is reachable in a dialog and stays minimized across failed retries",
  { tag: "@oversized-save" },
  async ({ page }) => {
    await createSession(page, "Recovery");
    const endpoint = new URL(page.url()).pathname.replace("/browser/", "/api/sessions/");
    const first = Promise.withResolvers<void>();
    const retry = Promise.withResolvers<void>();
    const attempts = [first, retry];
    await page.route(endpoint, async (route, request) => {
      if (request.method() !== "PATCH") return route.continue();
      const attempt = attempts.shift();
      if (!attempt) return route.continue();
      await attempt.promise;
      // Exceed the real route's size limit without changing the JSON.
      await route.continue({ postData: request.postData()!.padEnd(1_000_001) });
    });
    const pan = page
      .getByRole("group", { name: "Genome browser controls" })
      .getByRole("button", { name: "Pan right", exact: true });
    const warning = page.getByRole("alert").filter({ hasText: "too large or invalid to save" });
    try {
      await pan.click();
      await page.getByRole("button", { name: "Add tracks", exact: true }).click();
      await page.getByRole("button", { name: "Add custom tracks", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Add custom tracks" });
      await expect(dialog).toBeVisible();
      first.resolve();
      await expect(warning).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).focus();
      await page.keyboard.press("Tab");
      await expect(warning.getByRole("button", { name: "Close without saving" })).toBeFocused();
      await dialog.getByRole("button", { name: "Cancel" }).click();

      await warning.getByRole("button", { name: "Minimize notification" }).click();
      const minimized = page.getByRole("button", { name: "Show error" });
      await expect(minimized).toBeVisible();
      await pan.click();
      await expect(page.getByText("Saving…", { exact: true })).toBeVisible();
      await expect(warning).toHaveCount(0);
      retry.resolve();
      await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
      await expect(minimized).toBeVisible();

      await pan.click();
      await expect(page.getByText("All changes saved")).toBeVisible();
      await expect(minimized).toHaveCount(0);
      await expect(warning).toHaveCount(0);
    } finally {
      first.resolve();
      retry.resolve();
    }
  },
);
