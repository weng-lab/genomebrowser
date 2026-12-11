import { act } from "react";

/** Open a track's settings through its visible inline or compact controls. */
export async function openTrackSettings(title: string, host: ParentNode = document) {
  const opener = host.querySelector(`button[aria-label="Actions for track ${title}"]`);
  if (opener) {
    await act(async () => {
      opener.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }
  const control =
    host.querySelector(`button[aria-label="Settings for ${title}"]`) ??
    document.querySelector(
      `[role="dialog"][aria-label="Actions for track ${title}"] button[aria-label="Settings for ${title}"]`,
    );
  if (!control) {
    throw new Error(`No settings control for ${title}`);
  }
  await act(async () => {
    control.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}
