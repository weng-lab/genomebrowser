# Browser navigation and image export

Browser navigation and image export lets a user move across the genome with coordinate search and pan/zoom controls, reorder tracks by metadata or title with `Sort tracks`, and export the current browser view as SVG or PNG via `Download`.

## Sub-features

- `nav-pan-zoom` pans left/right and zooms in/out using the toolbar controls and updates the displayed coordinates and span.
- `nav-region-search` opens the coordinate search field, navigates to entered `chr:start-end` coordinates, and persists the region to the session.
- `nav-copy-region` copies the current region coordinates and shows the confirmation snackbar.
- `clinvar-annotations` shows indexed density in wide views, matches any selected molecular consequence per SNV, and closes details when the main data source changes.
- `tracks-sort` opens `Sort Tracks`, adds a sort criterion, applies order, keeps track sets together using the first child's values, and keeps pinned tracks and sets at the top.
- `tooltip-dismissal` clears control hints and genomic-data tooltips when clicking, opening menus, pressing Escape, scrolling/resizing, or leaving the window, and allows them to show again on a fresh hover.
- `image-download` opens the `Download image` tab in the right panel, showing the panel if it is hidden, chooses SVG or PNG options, and downloads an exported image once tracks finish loading. Opening it moves focus to the tab. The tab stays open after a download, confirms it with `Downloaded SVG image.` or `Downloaded PNG image.`, and clears a typed file name. The confirmation goes away once an option, the file name, or the browser region changes. Closing and reopening it keeps the format, resolution, and contents chosen; switching sessions closes it and resets them.

## How to get to it (user POV)

- Open any session at `/browser/<id>` so the `ControlToolbar` and `GenomeBrowser` render.
- Use `Pan left`, `Pan right`, `Pan magnitude`, `Zoom out`, `Zoom in`, and `Zoom magnitude` in the `Navigate` group.
- Click the displayed region coordinates button (`Edit region <chr:start-end>`) to type new coordinates, or click `Copy current region`.
- In a saved session with ClinVar, open `Settings for ClinVar SNVs` from its track actions to set molecular consequence filters or change the source. Select a feature for its details.
- Click `Sort tracks` or `Download` in the toolbar's management actions. `Download` opens the `Download image` tab in the right panel instead of a dialog; the right panel's `New tab` launcher also offers it while a session is open.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes) and a fresh `hg38` session is open at `/browser/<id>` (default view `chr12:53,372,923-53,423,700` with `Coordinates`, `GENCODE 50 basic`, and `Human cCREs`).
- Wait for initial track loading to settle: `verify-web.mjs browser wait --fn "!document.querySelector('[role=\"progressbar\"], svg animateTransform[type=\"rotate\"]')"`.

- **Zoom in and pan right.** Record the starting region button label with `verify-web.mjs browser snapshot -i`. Run `verify-web.mjs browser find role button click --name "Zoom in" --exact` and confirm the displayed span shrinks by roughly 3× (from `50,778 bp` to `16,926 bp`). Then run `verify-web.mjs browser find role button click --name "Pan right" --exact` and confirm the displayed start and end coordinates shift right. Wait for `All changes saved`.
- **Jump by coordinate search.** Click the region button (`Edit region ...`), enter a coordinate range, and submit. Run `verify-web.mjs browser snapshot -i` to grab the `Edit region ...` button ref, click it, fill the `Region, gene, SNP or cCRE` search field with `chr12:53380000-53410000`, and click `Go to search result` (`verify-web.mjs browser find role button click --name "Go to search result" --exact`) or press `Enter`. Confirm the displayed region updates to `chr12:53,380,000-53,410,000` and wait for `All changes saved`.
- **Confirm region persistence.** Reload (`verify-web.mjs browser reload`) and wait for tracks to settle (`verify-web.mjs browser wait --fn "!document.querySelector('[role=\"progressbar\"], svg animateTransform[type=\"rotate\"]')"`). Confirm the toolbar still shows the navigated `chr12` region rather than reverting to the default starter coordinates.
- **Inspect ClinVar density and details.** Open a session containing the ClinVar track set. Navigate to `chr17:36,000,001-50,000,000` and wait for the SNV density graph. In a compact view, filter SNVs by `Molecular consequence` and confirm a variant with that consequence among several remains visible. In Dense or Squish, use a filter combination that leaves no visible annotations and check `verify-web.mjs browser wait --text "No ClinVar annotations in view"`. Clear the filter, open a visible SNV's details, then use track settings to change its source and restore the original URL. Confirm the old details stay closed. Select an interpretation circle twice and confirm its matching submissions appear on both opens.
- **Sort tracks.** Click `Sort tracks`: `verify-web.mjs browser find role button click --name "Sort tracks"`. Confirm the `Sort Tracks` dialog opens with `Apply order` initially disabled. Choose a sort option (for example, `Title`) in the option picker, confirm `Apply order` becomes enabled, and click `verify-web.mjs browser find role button click --name "Apply order"`. Confirm the dialog closes and the pinned `Coordinates` ruler remains first. Repeat in a session with a track set and a standalone track whose title falls between the children's titles. The dialog explains the first-child rule. Verify ascending and descending sorts move the bracket and its children together, preserving their order. Wait for `All changes saved` and reload to confirm the order persists.
- **Navigate track actions by keyboard.** Open a track's context menu from its left control handle with Shift+F10. The first enabled action receives focus. Use the arrow keys to move within the menu, then press Tab. Confirm the menu closes and focus moves to the next control. Repeat with Shift+Tab to move to the previous control.
- **Dismiss tooltips during interactions.** Hover a visible genomic feature until its details appear. Press Escape (`verify-web.mjs browser press Escape`) and confirm the tooltip disappears. Hover again and start a pan or open the feature's context menu; the old tooltip must disappear and remain absent during the interaction. Hover a track's dots or settings control, activate it, and confirm the hover hint does not cover the popup or reappear when focus returns. Scroll or switch away from the window with a tooltip open, then return and confirm no stale hint remains. Fresh hovering and keyboard Tab focus must still reveal the corresponding control hint.
- **Download image.** Wait until no track loading spinner is present, then run `verify-web.mjs browser find role button click --name "Download"`. Confirm the right panel shows the `Download image` tab, selected, with `SVG` selected by default and `Download SVG` enabled, and that no dialog opens. Switch to PNG (`verify-web.mjs browser find role radio click --name "PNG"`), confirm the `Resolution` radio group (`1×`, `2×`, `3×`) appears and the button reads `Download PNG`, then trigger a download into the evidence directory (`verify-web.mjs browser download 'button:has-text("Download PNG")' /tmp/gb-verify-evidence/<runId>/browser/exported.png`) or switch back to SVG and download `.svg`. Confirm the downloaded file is non-empty, the tab stays open, and it reads `Downloaded PNG image.` (or `Downloaded SVG image.`). Switch to `SVG` and confirm the confirmation is gone. Close the tab by focusing it and pressing Delete, or by clicking its `×` (`[title="Close Download image"]`), or switch sessions and confirm it closes, leaving `AI Assist` if it was open or the `New tab` launcher if not.
- **Proof.** Capture before/after navigation screenshots and a snapshot: `verify-web.mjs screenshot browser/after-nav`, `verify-web.mjs snapshot browser/after-nav`, and verify `verify-web.mjs browser errors` is empty.

## Gotchas

- `Download SVG` / `Download PNG` stays disabled with `Waiting for tracks to finish loading…` while tracks are still loading. Always wait for `!document.querySelector('[role="progressbar"], svg animateTransform[type="rotate"]')` first.
- Coordinate search currently accepts coordinate ranges (such as `chr12:53380000-53410000`); gene/SNP/cCRE lookup is not enabled in the web app yet.
- Default starter tracks fetch data from `users.wenglab.org` and `downloads.wenglab.org`. If external network access is blocked, track loading may fail; report that precondition instead of marking track rendering verified.
- `Copy current region` may show the fallback notice (`Could not copy...`) in headless browser contexts without clipboard permissions.
