# ADR 0009: Right panel tabs replace the app's tool dialogs

- Status: accepted
- Date: 2026-12-03

## Context

The browser page opens its tools as modal dialogs: Sort tracks, Download image, and Add tracks from the toolbar, and track settings (with metadata and track download) from a track's menu. A dialog covers the browser, so the user cannot see the effect of a setting while changing it, and only one tool can be open at a time. AI Assist already lives in the right panel beside the browser.

## Decision

In `apps/web`, a tool opens as a tab in the right panel instead of a dialog, like a file in an editor: a tab exists only once the user opens it, and closing it removes it.

- **Frame.** The tab strip and its state belong to `shared/workspace`, with no domain imports. A page lists the tabs it can show in `WorkspacePage`'s `right`, each with an `id`, `title`, `icon`, and `children`. Content inside the page opens one with `useOpenTab()(id)`, which shows the right panel and shows the tab if it is already open.
- **Ids name what a tab shows**, such as `settings/<trackId>`, so asking again for the same thing shows the open tab instead of a second one. A page can list a tab per track, since content mounts only when its tab opens. An open id the page stops listing, such as a removed track's, drops out of the strip.
- **Lifetimes.** Open tabs stay mounted while another tab shows, so drafts survive switching. Closing a tab unmounts it, except the page's main tab (the first listed, AI Assist on the browser page): it stays mounted, so closing it never stops a run, and the title row's button reopens it as it was. Tabs belong to the page: leaving the page closes them, while the panel's width and visibility carry across pages.
- **Look.** The strip is compact: inactive tabs show only their icon, with the title in a tooltip, and the shown tab shows icon, title, and close button over an inset underline. Every tab therefore needs an icon; the type requires one.
- **Dialogs remain** for confirmations and anything that must interrupt, such as `ConfirmDeleteDialog`.

## Moving a tool into a tab

1. Expose the tool's body as a component without a dialog shell, in the package that owns it. Packages keep their dialogs for other embedders and compose them from the body, as `HighlightDialog` does from `HighlightForm`.
2. Add a tab to `BrowserPage`'s `right` list, with an id from `browserTabs` in `features/browser/panels.ts`.
3. Replace the code that opens the dialog with `openTab(id)`, and delete the app's dialog state.
4. Keep the tool's controls behind the agent's control lock, which already disables the browser's toolbar.
5. Update the tool's `verify-web` feature file and its tests in the same change.

| Tool | Opened from | Owner of the body | What moving it needs |
| --- | --- | --- | --- |
| AI Assist | Title row | `apps/web` agent feature | Done: the browser page's main tab |
| Add tracks | Browser toolbar | `apps/web` (`AddTracksDialog`) | App-only: split the form from the dialog |
| Sort tracks | Browser toolbar | `@weng-lab/genomebrowser-ui` (`TrackSortDialog`) | Export the sort form as a primitive |
| Download image | Browser toolbar | `@weng-lab/genomebrowser-ui` (`DownloadImageDialog`) | Export the download form as a primitive |
| Track settings, metadata, track download | A track's menu | `@weng-lab/genomebrowser` (`SettingsModalController`) | Core must let the host choose where settings open (for example a `GenomeBrowser` callback when settings are requested) and export the settings body; without the callback, core keeps its modal |
| Agent image preview | An agent reply | `apps/web` (`ImagePreviewDialog`) | Optional; decide when it moves |

## Consequences

The browser stays visible and interactive while a tool is open, and several tools can be open at once. Package changes for Sort tracks, Download image, and track settings are additive, so other embedders keep their dialogs. Tab state is not part of the session snapshot, so reopening a session starts with only AI Assist. Agent commands are unaffected: they change the same stores whether or not a tab is open.
