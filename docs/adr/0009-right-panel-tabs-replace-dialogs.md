# ADR 0009: Right panel tabs replace the app's tool dialogs

- Status: accepted
- Date: 2026-12-03

## Context

The browser page opens its tools as modal dialogs: Sort tracks, Download image, and Add tracks from the toolbar, and track settings (with metadata and track download) from a track's menu. A dialog covers the browser, so the user cannot see the effect of a setting while changing it, and only one tool can be open at a time. AI Assist already lives in the right panel beside the browser.

## Decision

In `apps/web`, a tool opens as a tab in the right panel instead of a dialog, like a file in an editor: a tab exists only once the user opens it, and closing it removes it.

- **Frame.** The tab strip and its state belong to `shared/workspace`, with no domain imports. A page lists the tabs it can show in `WorkspacePage`'s `right`, each with an `id`, `title`, `icon`, and `children`. Content inside the page opens one with `useOpenTab()(id)`, which shows the right panel, shows the tab if it is already open, and moves focus to the tab, as opening a dialog would. The panel's own toggles, the header's right panel toggle, the title row's button, and Ctrl+Alt+B, leave focus where it is. The right panel toggle mirrors the left panel's: it floats at the window's right edge, over the panel's title row while the panel shows and over the page's title row while it is hidden.
- **Launcher.** The strip ends in a New tab button that opens the launcher, the frame's own tab listing every tab the page offers, with focus on the first. The launcher holds the place of the next tab: choosing one, or opening one from elsewhere on the page, opens it in the launcher's place, or shows it if it is already open. Pages list nothing extra for it.
- **Starts hidden.** The right panel starts hidden, with only the launcher open, so the browser has the page's full width until the user asks for a tool or the agent. Showing the panel before any tab is open, with its toggle or Ctrl+Alt+B, lists what the page offers; the title row's button opens the main tab in the launcher's place.
- **Ids name what a tab shows**, such as `settings/<trackId>`, so asking again for the same thing shows the open tab instead of a second one. An open id the page stops listing, such as a removed track's, drops out of the strip.
- **Lifetimes.** Open tabs stay mounted and laid out while another tab shows, so drafts and scroll positions survive switching, and the chat keeps scrolling to new replies. Closing a tab unmounts it, except the page's main tab (the first listed, AI Assist on the browser page): it is mounted from the start and stays mounted, so it keeps its remote control connection before it is first opened, closing it never stops a run, and the title row's button reopens it as it was. Closing the last tab leaves the launcher in its place, so an open panel is never empty; closing the launcher hides the panel, and Ctrl+Alt+B shows the launcher again. A tool that should reopen as the user left it, as its dialog's choices did, keeps them with `useTabMemory`, which the frame holds while the tab is closed. Tabs belong to the page: leaving the page closes them, while the panel's width and visibility carry across pages. A page that shows something that can change under it, such as the open session, passes it as `WorkspacePage`'s `rightScope`: when it changes, every tab but the main one closes and what tabs remembered is forgotten.
- **Look.** The strip is compact: inactive tabs show only their icon, with the title in a tooltip, and the shown tab shows icon, title, and close button over an inset underline. Every tab therefore needs an icon; the type requires one.
- **Order.** The user can drag tabs into any order, with `@dnd-kit/sortable` as in the Sort tracks priority list (on a touch screen after a long press, so a swipe still scrolls the strip), or move the focused tab one place with Ctrl+Shift+PageUp and PageDown, as in an editor or a browser. A keyboard move is announced, since the moved tab keeps focus. dnd-kit's own keyboard dragging is left off: the strip's arrow keys move focus and Enter and Space select. A drag drops on the tab nearest the pointer, not the dragged tab's center, since the shown tab is far wider than the icon-only tabs it passes. A drag that ends does not select the tab. The launcher stays last, where the next tab opens, and like the rest of tab state, the order is not saved.
- **Dialogs remain** for confirmations and anything that must interrupt, such as `ConfirmDeleteDialog`.

## Before more tabs arrive

These must be in place by the change named in each:

1. **Tool tabs belong to one session (done with Download image).** The browser page persists while the user switches sessions, so its tabs would too, still holding the previous session's tracks. The frame's `rightScope` does the closing, and `BrowserPage` passes it the open session's id. AI Assist already resets itself per session.
2. **The control lock covers tools that change the session (done with Sort tracks).** The right panel stays usable while the agent holds control, so Stop keeps working; taking control used to close the Sort tracks dialog, and still closes the Add tracks dialog. Such a tab sets `BrowserToolTab`'s `changesSession`, which wraps it in `AgentControlBoundary`, so it dims and goes inert with the browser. Download image changes nothing in the session, so like its dialog before, it stays usable while the agent holds control.
3. **Tabs per item are built from their id (done with track settings).** Listing every tab a page could show suits tools with one tab each, but a tab per track would make the launcher list every track. `WorkspacePage` takes `right` for the tabs it lists, which the launcher offers, and `rightTab`, which builds a tab for an open id it does not list, such as `settings/<trackId>`, and returns nothing once the track is gone, so the tab drops out.

## Moving a tool into a tab

1. Expose the tool's body as a component without a dialog shell, in the package that owns it. Packages keep their dialogs for other embedders and compose them from the body, as `HighlightDialog` does from `HighlightForm`.
2. Add the tab to `BrowserPage`'s `tools`, which it offers in the right panel, launcher included, only while a session is open, with an id from `browserTabs` in `features/browser/panels.ts`. Build its content on `BrowserToolTab`, which gives it the open session's stores and the panel's padding and scrolling, and keep choices the dialog kept with `useTabMemory`.
3. Replace the code that opens the dialog with `openTab(id)`, and delete the app's dialog state.
4. Update the tool's `verify-web` feature file and its tests in the same change.

| Tool | Opened from | Owner of the body | What moving it needs |
| --- | --- | --- | --- |
| AI Assist | Title row | `apps/web` agent feature | Done: the browser page's main tab |
| Add tracks | Browser toolbar | `apps/web` (`AddTracksDialog`) | App-only: split the form from the dialog |
| Sort tracks | Browser toolbar | `@weng-lab/genomebrowser-ui` (`TrackSortForm`) | Done: the form is exported, follows track changes, and the tab stays open after Apply order |
| Download image | Browser toolbar | `@weng-lab/genomebrowser-ui` (`DownloadImageForm`) | Done: the form is exported, the tab stays open after a download, and reopening it keeps the choices |
| Track settings, metadata, track download | A track's settings control | `@weng-lab/genomebrowser` | Done: `GenomeBrowser`'s `trackSettings` calls the host's `onOpen` instead of opening core's window, and core renders the track's settings into the element the host gives it, through a portal. Exporting the body alone would not do: module settings forms call the browser's hooks and track download uses its data controller, so they must render within the browser. Track set settings keep core's window for now |
| Agent image preview | An agent reply | `apps/web` (`ImagePreviewDialog`) | Optional; decide when it moves |

## Consequences

The browser stays visible and interactive while a tool is open, and several tools can be open at once. Package changes for Sort tracks, Download image, and track settings are additive, so other embedders keep their dialogs. Tab state is not saved: a reload starts with the panel hidden and forgets what tool tabs remembered, and switching sessions closes tool tabs. Moving track settings changed the [code standards](../design/code-standards.md) rule that core owns the settings dialog shell: core owns the track settings and their window, and a host can show them in its own element instead. Agent commands are unaffected: they change the same stores whether or not a tab is open.
