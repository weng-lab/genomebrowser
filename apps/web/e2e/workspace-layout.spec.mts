import { captureJourney, createSession, expect, test } from "./workspace.mts";

test("drag a panel edge, collapse and reopen it, then restore its size and tab on reload", async ({
  page,
}) => {
  await createSession(page, "Workspace");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Download image" });
  const png = panel.getByRole("radio", { name: /PNG/ });
  await png.check();
  const edge = page.getByRole("separator", { name: "Resize right panel" });
  await edge.hover();
  const start = (await edge.boundingBox())!;
  const x = start.x + start.width / 2;
  const y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y, { steps: 5 });
  await page.mouse.up();
  const moved = () => edge.evaluate((element) => Math.round(element.getBoundingClientRect().left));
  const expected = Math.round(start.x - 80);
  await expect.poll(moved).toBe(expected);

  await page.getByRole("button", { name: "Hide right panel" }).click();
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Show right panel" }).click();
  await expect(png).toBeChecked();
  await page.reload();
  await expect(png).toBeChecked();
  await expect.poll(moved).toBe(expected);
  await captureJourney(page, "resized-download-panel");
});

test("keyboard resizing leaves room for the genome and keeps the chosen width across pages", async ({
  page,
}) => {
  await createSession(page, "Keyboard");
  const edge = page.getByRole("separator", { name: "Resize left panel" });
  const controls = page.getByRole("group", { name: "Genome browser controls" });
  const initial = (await controls.boundingBox())!.width;
  const width = (await edge.getAttribute("aria-valuemax"))!;
  await edge.press("End");
  await expect(edge).toHaveAttribute("aria-valuenow", width);
  await expect.poll(async () => (await controls.boundingBox())?.width).toBeLessThan(initial);
  await page.getByRole("link", { name: "Collections", exact: true }).click();
  await expect(page.getByRole("tree", { name: "My collections" })).toBeVisible();
  await expect(edge).toHaveAttribute("aria-valuenow", width);
  await page.getByRole("link", { name: "Browser", exact: true }).click();
  await expect(controls).toBeVisible();
  await expect(edge).toHaveAttribute("aria-valuenow", width);
});
