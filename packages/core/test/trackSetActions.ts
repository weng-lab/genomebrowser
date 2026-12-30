import { interact } from "@weng-lab/render-probe/mount";
import { expect } from "vitest";

/** Exercise the public keyboard menu rather than reaching into the track store. */
export async function openTrackSetMenu(title: string) {
  const opener =
    document.querySelector<SVGGElement>(`[aria-label="Actions for track set ${title}"]`) ??
    document.querySelector<SVGGElement>(`[aria-label="Show track set ${title}"]`);
  expect(opener).not.toBeNull();
  await interact(() => {
    opener!.focus();
    opener!.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
  });
  return opener!;
}

export async function chooseTrackSetAction(title: string, label: string) {
  await openTrackSetMenu(title);
  const item = document.querySelector<HTMLElement>(`[role^="menuitem"][aria-label="${label}"]`);
  expect(item).not.toBeNull();
  return interact(() => item!.click());
}
