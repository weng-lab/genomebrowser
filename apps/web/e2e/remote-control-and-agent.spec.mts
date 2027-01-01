import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Page } from "@playwright/test";
import { captureJourney, createSession, expect, goToRegion, test } from "./workspace.mts";

test("account settings keep wrapped help separate from headings and status", async ({ page }) => {
  await createSession(page, "Settings");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Account settings", level: 2 })).toBeVisible();
  const remote = page.getByRole("region", { name: "Remote control" });
  const removals = page.getByRole("region", { name: "Agent removals" });
  const preferences = page.getByRole("form", { name: "Agent preferences" });
  const label = "Allow agents to control my sessions";
  const toggle = remote.getByRole("switch", { name: label });
  await expect(remote).toHaveAccessibleDescription("");
  await expect(toggle).toBeEnabled();
  await expect(remote.getByRole("status")).toHaveText("Connected");
  await expect(removals.getByRole("combobox")).toHaveAccessibleDescription(
    /Agents other than AI Assist can’t remove anything/,
  );

  await page.setViewportSize({ width: 320, height: 720 });
  const switchLabel = remote.getByText(label, { exact: true });
  const lines = await switchLabel.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });
  expect(lines).toBeGreaterThan(1);
  const labelBox = await switchLabel.boundingBox();
  for (const above of [remote.getByRole("heading", { level: 3 }), remote.getByRole("status")]) {
    const box = await above.boundingBox();
    expect(labelBox!.y).toBeGreaterThan(box!.y + box!.height);
  }

  for (const [section, above, help, described = section] of [
    [remote, switchLabel, /^Turning this off blocks AI Assist and other agents/, toggle],
    [removals, removals.getByRole("heading", { level: 3 }), /^Covers collections/],
    [
      preferences,
      preferences.getByRole("heading", { level: 3 }),
      /^For AI Assist across all sessions/,
      preferences.getByRole("textbox", { name: "Preferences" }),
    ],
  ] as const) {
    await expect(described).toHaveAccessibleDescription(help);
    const top = await above.boundingBox();
    const description = await section.getByText(help).boundingBox();
    expect(description!.y).toBeGreaterThan(top!.y + top!.height);
  }

  const input = preferences.getByRole("textbox", { name: "Preferences" });
  const save = preferences.getByRole("button", { name: "Save preferences" });
  await input.fill("Use hg38");
  await preferences.getByRole("button", { name: "Discard" }).click();
  await expect(input).toHaveValue("");
  await expect(save).toBeDisabled();
  await input.fill("Use hg38");
  await save.click();
  await expect(preferences.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(input).toHaveValue("Use hg38");
});

test("an agent can be stopped after leaving the browser, then navigate and save again", async ({
  page,
}) => {
  await createSession(page, "Agent session");
  await page.getByRole("button", { name: "AI Assist" }).click();
  const chat = page.getByRole("tabpanel", { name: "AI Assist" });
  const message = chat.getByRole("textbox", { name: "Message the agent" });
  await message.fill("take control and wait for stop");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(chat.getByText("Waiting for Stop.")).toBeVisible();
  const lock = page.getByText("The agent has control of the browser while it works.");
  await expect(lock).toBeVisible();

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("switch", { name: /Allow agents/ })).toBeChecked();
  await page.getByRole("link", { name: "Browser", exact: true }).click();
  await expect(lock).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(lock).toBeHidden();
  await expect(message).toBeEnabled();

  await message.fill("navigate to my example");
  await chat.getByRole("button", { name: "Send" }).click();
  const location = page.getByRole("button", { name: "Edit region chr1:1,001-2,000" });
  await expect(location).toBeVisible();
  await expect(message).toBeEnabled();
  await page.reload();
  await expect(location).toBeVisible();
});

test("agent control dismisses a deletion and the user can revoke access", async ({ page }) => {
  await createSession(page, "Remote control");
  const { client, sessionId } = await connect(page);
  const take = () => client.callTool({ name: "take_control", arguments: { sessionId } });
  try {
    await page.getByRole("button", { name: "AI Assist" }).click();
    await expect(page.getByText(/^Connected\. MCP tools/)).toBeVisible();
    await page.getByRole("button", { name: "Add region", exact: true }).click();
    await page.getByRole("textbox", { name: "Region name" }).fill("Keep me");
    await page.getByRole("button", { name: "Add current region" }).click();
    await page.getByRole("button", { name: "Delete all regions" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete all regions?" });
    await expect(confirm).toBeVisible();

    expect((await take()).structuredContent).toEqual({ held: true });
    await expect(confirm).toBeHidden();
    await page.getByRole("button", { name: "Take back control" }).click();
    await expect(confirm).toHaveCount(0);
    await page.getByRole("button", { name: /^Keep me chr12:/ }).click();

    await page.getByRole("link", { name: "Settings", exact: true }).click();
    const permission = page.getByRole("switch", {
      name: "Allow agents to control my sessions",
    });
    await permission.uncheck();
    await expect(permission).toBeEnabled();
    await page.reload();
    await expect(permission).toBeEnabled();
    await expect(permission).not.toBeChecked();
    expect(await take()).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("REMOTE_CONTROL_DISABLED") }],
    });
  } finally {
    await client.close();
  }
});

test("remote control follows a session switch and the user can download the new track", async ({
  page,
}) => {
  await createSession(page, "Measurements");
  const original = page.url();
  await page.getByRole("button", { name: "AI Assist" }).click();
  const connected = page.getByText(/^Connected\. MCP tools/);
  await expect(connected).toBeVisible();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("button", { name: "Actions for session Measurements" }).click();
  await page.getByRole("menuitem", { name: "Save a copy" }).click();
  await expect(page.getByRole("heading", { name: "Copy of Measurements" })).toBeVisible();
  await expect(page).not.toHaveURL(original);
  await expect(connected).toBeVisible();
  await goToRegion(page, "chr1:1-100");
  const { client, sessionId } = await connect(page);
  try {
    const added = await client.callTool({
      name: "add_tracks_from_urls",
      arguments: {
        sessionId,
        tracks: [{ url: "https://data.example.test/signal.bw", title: "Coverage" }],
      },
    });
    expect(added.structuredContent).toMatchObject({
      tracks: [{ title: "Coverage", type: "bigwig" }],
    });
    // The next tool reads from the database, even while the tab is still rendering.
    const saved = await client.callTool({ name: "list_tracks", arguments: { sessionId } });
    expect(saved.structuredContent).toMatchObject({
      tracks: expect.arrayContaining([
        expect.objectContaining({ title: "Coverage", type: "bigwig" }),
      ]),
    });
    await expect(page.getByText("-4.5", { exact: true })).toBeVisible();

    const downloads: string[] = [];
    page.on("download", (file) => downloads.push(file.suggestedFilename()));
    const preview = await client.callTool({
      name: "export_image",
      arguments: { sessionId, format: "svg", filename: "Measurement" },
    });
    expect(preview.structuredContent).toMatchObject({ filename: "Measurement.svg" });
    const dialog = page.getByRole("dialog", { name: "Exported image" });
    const image = dialog.getByRole("img", { name: "Preview of the exported genome browser image" });
    await expect(image).toBeVisible();
    await expect(image).not.toHaveJSProperty("naturalWidth", 0);
    await captureJourney(page, "export-preview");
    expect(downloads).toEqual([]);
    await dialog.getByRole("button", { name: "Download SVG" }).click();
    await expect.poll(() => downloads).toEqual(["Measurement.svg"]);
  } finally {
    await client.close();
  }
});

test(
  "a remote client learns when the server cannot save a track the tab just added",
  { tag: "@oversized-save" },
  async ({ page }) => {
    await createSession(page, "Save limit");
    await page.getByRole("button", { name: "AI Assist" }).click();
    await expect(page.getByText(/^Connected\. MCP tools/)).toBeVisible();
    const { client, sessionId } = await connect(page);
    try {
      // Grow the wire payload past 1 MB with JSON whitespace. The real session
      // route decides whether to reject the write and the tab reports the result.
      await page.route(`/api/sessions/${sessionId}`, async (route, request) => {
        if (request.method() !== "PATCH") return route.continue();
        await route.continue({ postData: request.postData()!.padEnd(1_000_001) });
      });
      const added = await client.callTool({
        name: "add_tracks_from_urls",
        arguments: {
          sessionId,
          tracks: [{ url: "https://data.example.test/signal.bw", title: "Unsent" }],
        },
      });
      expect(added).toMatchObject({
        isError: true,
        content: [{ text: expect.stringMatching(/^NOT_SAVED:.*1 MB/) }],
      });
      const saved = await client.callTool({ name: "list_tracks", arguments: { sessionId } });
      expect(saved.structuredContent).toMatchObject({
        tracks: expect.not.arrayContaining([expect.objectContaining({ title: "Unsent" })]),
      });

      const alert = page.getByRole("alert").filter({ hasText: "too large or invalid to save" });
      await expect(alert).toBeVisible();
      await alert.getByRole("button", { name: "Minimize notification" }).click();
      const chat = page.getByRole("tabpanel", { name: "AI Assist" });
      await chat.getByRole("textbox", { name: "Message the agent" }).fill("Show genes");
      await chat.getByRole("button", { name: "Send" }).click({ trial: true });
      await page.getByRole("button", { name: "Show error" }).click();
      await expect(alert).toBeVisible();
      await page.getByRole("link", { name: "Collections", exact: true }).click();
      await expect(page.getByRole("button", { name: "Add collection", exact: true })).toBeVisible();
      await expect(alert).toBeVisible();
      await page.getByRole("button", { name: "Close without saving" }).click();
      await expect(alert).toHaveCount(0);
    } finally {
      await client.close();
    }
  },
);

async function connect(page: Page) {
  const sessionId = new URL(page.url()).pathname.split("/").pop();
  const token = (await page.context().cookies()).find(({ name }) => name === "__session")!;
  const client = new Client({ name: "remote-client", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", page.url()), {
      requestInit: { headers: { authorization: `Bearer ${token.value}` } },
    }),
  );
  return { client, sessionId };
}
