# Manage tracks

`Manage tracks` lists every track in the open session, in browser order, with each track set's tracks under it, and lets the user sort them, group them in new track sets, move tracks into and out of sets, hide or show and pin or unpin tracks and sets, open their settings, and remove a track or a set from the session, with Undo.

## Sub-features

- `manage-list` shows a `Tracks` heading with the session's track count, then a list named `Session tracks`: each standalone track is a row with a dot in its color (faded while hidden), its title, and, under it, `Pinned` or `Hidden` when they apply; each track set is a gray header with its name in a pill, its track count, and `Pinned`/`Hidden` when they apply, outlined together with its tracks. Clicking a set's name collapses or expands its tracks. The list follows changes made anywhere, such as dragging tracks in the browser or adding them from the Tracks panel. With no tracks, it reads `No tracks in this session` and points to the Add tracks panel.
- `manage-sort` opens the sort (see `tracks-sort` in [Browser navigation](./browser-navigation.md)) under the heading from the `Sort tracks` header button, which closes it again. The sort scrolls with the list, and an unapplied sort stays while it is closed or the `New track set` form is open, until the tab closes.
- `manage-new-set` opens a `New track set` form from the `New track set` header button (a folder with a plus) or a standalone track's `New set with this track` menu item, which starts with that track checked. The form takes an optional name (blank uses the first free `Track set N`) and the tracks in no set; `Create set` with fewer than two tracks shows `Choose at least 2 tracks for the set.` and stays open. The set takes the place of its first track, and its tracks follow in browser order.
- `manage-move` moves a track with its `Actions for track <title>` menu: `Move to set` opens the other sets (pinned sets and sets that lock their tracks are left out, and the item is disabled when none can take it), and `Take out of set` puts it just after its set. Both are disabled for a pinned track or a track in a pinned set until it is unpinned. A set left with one track ungroups.
- `manage-visibility` hides or shows a track (`Hide <title>` / `Show <title>`) or a whole set (`Hide track set <name>` / `Show track set <name>`) with its eye button. A hidden track's title fades.
- `manage-settings` opens a track's settings tab by clicking its row, and a set's from its `Actions for track set <name>` menu's `Settings`. Manage tracks keeps itself when it opens them, so a settings tab opens beside it rather than replacing it.
- `manage-set-actions` renames a set from the name field at the top of its `Actions for track set <name>` menu (applies as typed), ungroups it with `Ungroup`, or removes it with its tracks with `Remove set and its tracks`, after a confirmation.
- `manage-pin` pins or unpins a track with its pin button (`Pin <title>` / `Unpin <title>`), which fills while pinned. A track in a set pins with its whole set (`Pin <title> with its track set`), as does the set's own pin button (`Pin track set <name>`).
- `manage-remove` removes a track with `Remove from session` in its `Actions for track <title>` menu, and a set with its tracks from the set's menu after a confirmation. There is no way to remove every track at once, so the ruler can't go by accident. A notice reads `Removed “<title>” from the session.` (or `Removed N tracks from the session.`) with `Undo`, which puts the tracks back where they were, in their sets (pinned or locked ones too), hidden if they were. Other tracks keep any visibility change made since. Removing a track closes its settings tab.
- `manage-lock` dims the tab and makes it inert while the agent holds control, and closes any open track or set menu or removal confirmation, so none can change the session under the agent; Undo then leaves the tracks removed and says so.

## How to get to it (user POV)

- Open any session at `/browser/<id>` and click `Manage tracks` (the layers icon) in the toolbar's management actions. It opens as a preview tab in the right panel.
- From the right panel's `New tab` launcher, choose `Manage tracks`.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes) and a fresh `hg38` session is open at `/browser/<id>` with `Coordinates` (pinned), `GENCODE 50 basic`, and `Human cCREs`.

- **Open and read the list.** Run `verify-web.mjs browser find role button click --name "Manage tracks"`. Confirm the selected right panel tab is `Manage tracks`, the heading reads `Tracks 3`, and `Session tracks` lists `Coordinates` (with `Pinned`), `GENCODE 50 basic`, and `Human cCREs`.
- **Make a set.** Click `New track set` (`find role button click --name "New track set" --exact`), check `GENCODE 50 basic` only, and click `Create set`: confirm `Choose at least 2 tracks for the set.` Check `Human cCREs` too, type `Annotations`, and click `Create set`. Confirm the form closes, the list shows an `Annotations` set with both tracks under it, the browser draws a set bracket beside them, and `All changes saved` appears. Click the set's name to collapse it, then again to expand it.
- **Move a track out and back in.** Open `Actions for track Human cCREs` from the list (use the [opening wait](../SKILL.md#wait-for-mui-menus-and-popovers)) and choose `Take out of set`: the set ungroups, as it has one track left. Make the set again, then add a fourth track from the Tracks panel, open its menu in Manage tracks, choose `Move to set`, then `Annotations`, and confirm it joins the end of the set.
- **Hide and show.** Click `Hide Human cCREs` and confirm the browser hides it and the row reads `Hidden`; click `Show Human cCREs`. Click `Hide track set Annotations` and confirm the set's tracks disappear from the browser; show it again.
- **Open settings.** Click the `GENCODE 50 basic` row: a `GENCODE 50 basic` settings tab opens beside `Manage tracks`, which is still in the strip and no longer a preview.
- **Remove and Undo.** Open `Actions for track GENCODE 50 basic` and choose `Remove from session`: the row and the browser track go, and the notice reads `Removed “GENCODE 50 basic” from the session.` Click `Undo` and confirm it is back in the same place and set. Wait for `All changes saved` and reload to confirm the final state persists.
- **Proof.** Capture `verify-web.mjs screenshot manage-tracks/list` with a set expanded and `verify-web.mjs snapshot manage-tracks/list`, and check `verify-web.mjs browser errors` is empty.

## Gotchas

- The browser's own track controls use the same `Actions for track <title>` name as the rows in Manage tracks. Scope clicks to the right panel (`#right-panel`) or use a fresh `snapshot -i` ref.
- The Undo notice lasts about six seconds (longer while hovered or focused); click it promptly.
- Undo puts tracks back where they were when removed, so tracks moved in the meantime also return to their earlier places.
