import { expect } from "vitest";
import type { Probe } from "@weng-lab/render-probe";

/** Exercise the public keyboard menu rather than reaching into the track store. */
export async function openTrackSetMenu(probe: Probe, title: string) {
  const opener =
    document.querySelector<SVGGElement>(`[aria-label="Actions for track set ${title}"]`) ??
    document.querySelector<SVGGElement>(`[aria-label="Show track set ${title}"]`);
  expect(opener).not.toBeNull();
  await probe.measure(() => {
    opener!.focus();
    opener!.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
  });
  return opener!;
}

export async function chooseTrackSetAction(probe: Probe, title: string, label: string) {
  await openTrackSetMenu(probe, title);
  const item = document.querySelector<HTMLElement>(`[role^="menuitem"][aria-label="${label}"]`);
  expect(item).not.toBeNull();
  return probe.measure(() => item!.click());
}
