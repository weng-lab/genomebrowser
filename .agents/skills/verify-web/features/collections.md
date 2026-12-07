# Tracks and collections

A signed-in user keeps named collections of tracks. A collection holds its own copies: the same file in two collections is two tracks with their own settings, and collections never change sessions. The **Collections** page (`/collections`) browses and manages collections and the Library; it doesn't know about sessions. The browser's **Tracks** left panel is where collection and Library tracks go into the open session, and where the session's tracks are saved to a collection. The Library holds read-only curated collections that everyone can browse, signed in or not. The Tracks panel is a temporary design until the final one lands.

## Sub-features

- `collections-browse` shows a `Tracks and collections` tree on the Collections page: `My collections` and each of the user's collections, then `Library` and its collections, each with a track count. `My collections` lists the collections in a grid; a collection or the Library lists tracks (Name, Type, File type, Source) with search and checkbox selection. The page has a plain white background with no card behind the grid. Both grids sort by clicking a column header, and have column menus (`<column> column menu`) to sort and filter; the `Filter` button beside the search opens the same filter panel. Type and File type filter by a list of values. Changing a filter clears the selection. While rows are selected, the column header row turns into the `Selection` toolbar (`N tracks selected`, Copy, Move, Remove, `Clear`), so the rows never move; the select-all checkbox stays beside it.
- `collections-default` sends tracks saved without a chosen collection to the `Default collection` (inbox icon), made on the first such save. It can be renamed or deleted like any collection; the next such save makes a new one.
- `collections-save-by-url` saves tracks from URLs, track lines, or spreadsheet cells through `Add tracks`: on `My collections` into the default collection, inside a collection into that one.
- `collections-create` creates a collection from `Add collection`, or with copies of chosen tracks from `Copy to collection` → `New collection…`.
- `collections-copy-move` copies tracks to a collection (from the Library or a collection) or moves them between the user's collections, from a track's row menu or the selection bar.
- `collections-remove-undo` removes tracks from a collection (`Remove from collection`) with `Undo` in the notice at the bottom center. Adding, copying, and moving also offer `Undo`. The notice shows one message at a time: a newer one, including the Tracks panel's, replaces it.
- `collections-delete` deletes a collection and its tracks after confirmation, with `Undo` for about six seconds; the deletion goes through when the offer ends. Sessions keep the tracks they have.
- `tracks-panel` lists the user's collections and the Library in the browser's `Tracks` left panel. Each track has an add button, replaced by a check (`<title> is loaded`) when the open session shows the same file; the starter GENCODE and cCRE tracks show as loaded under `Reference annotations`. Each collection has an add-all button, which skips loaded files and says how many. `Search tracks` filters every group. `Save session tracks` saves copies of the session's file tracks to a collection. `Manage collections` goes to the Collections page.
- `collections-signed-out` shows only the Library on the Collections page, listed without checkboxes or row menus, and in the Tracks panel, where adding and saving are unavailable without an open session.

## How to get to it (user POV)

- Click `Collections` in the left rail, or `Manage collections` at the bottom of the browser's Tracks panel.
- On the browser, click `Tracks` in the left rail to show the Tracks panel (from another page, `Tracks` goes to the browser with the panel shown).
- On the Collections page, choose a tree entry; select rows with the grid's checkboxes (`Select row`, `Select all rows`) for the selection bar, or open a row's `Actions for track <title>` / `Actions for collection <name>` menu. A collection's own `Actions for collection <name>` button beside its title offers Rename and Delete collection.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes, signed in) and an `hg38` session is open at `/browser/<id>` (create one as in [Sessions](./sessions.md)). The test user starts with no collections.

- **Add from the Tracks panel.** Run `verify-web.mjs browser find role button click --name "Tracks" --exact`, wait for `ENCODE aggregate signals`, and expand it (`verify-web.mjs browser find role button click --name "ENCODE aggregate signals"`). Click `verify-web.mjs browser find role button click --name "Add Aggregate DNase, all ENCODE biosamples to the session" --exact`. The notice at the bottom center reads `Added Aggregate DNase, all ENCODE biosamples.`, the track renders, the row shows `Aggregate DNase, all ENCODE biosamples is loaded`, and `All changes saved` appears. Click `Add ENCODE aggregate signals to the session` (`--exact`); the message reads `Added 4 tracks. 1 was already loaded.`
- **Save the session's tracks.** Click `Save session tracks`. The dialog lists the session's file tracks (not `Coordinates`) with `Default collection` chosen; click `Save 7 tracks`. The notice reads `Added 7 tracks to Default collection` and `My collections` in the panel lists `Default collection`.
- **Copy Library tracks into a new collection.** Click `Manage collections` (`verify-web.mjs browser find role link click --name "Manage collections"`), then the `ENCODE aggregate signals` tree item under `Library`. Take a `snapshot -i` and click two rows' `Select row` checkboxes by ref (every row's checkbox has that name; its hint names the row); the bar reads `2 tracks selected`. Click `Copy to collection`, then `New collection…`, fill `verify-web.mjs browser find role textbox fill --name "Collection name" "Favorite signals"`, and click the dialog's `Create collection`. `Favorite signals 2` appears under `My collections` in the tree.
- **Save a track by URL into the collection.** Choose `Favorite signals` in the tree, then `Add tracks`. Fill `URLs, track lines, or spreadsheet cells` with `track type=bigWig name="My DNase copy" bigDataUrl=https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw`, click `Review`, then `Add 1 track`. The notice reads `Added My DNase copy to Favorite signals`, the grid lists it with Source `Custom`, and the tree shows `Favorite signals 3`.
- **Move and undo.** Open `Actions for track My DNase copy` (`--exact`), choose `Move to collection`, then `Default collection`. The notice reads `Moved My DNase copy to Default collection`; click `Undo` without `--exact` (`verify-web.mjs browser find role button click --name "Undo"`) and the track is back.
- **Remove and undo.** Open `Actions for track Aggregate H3K27ac, all ENCODE biosamples` (`--exact`), click `Remove from collection`, wait for `Removed Aggregate H3K27ac`, and click `Undo`. The notice reads `Restored` and the track is listed again.
- **Delete the collection.** Choose `My collections`, open `Actions for collection Favorite signals` (`--exact`), click `Delete collection`, and confirm. Wait for `Deleted Favorite signals`, then for it to disappear, then reload: the tree shows no `Favorite signals`. Go back to the browser: the session still has every track it had.
- **Signed out.** Launch with `--signed-out` and click `Collections`. The tree lists only `Library`, the page opens on the Library, and its grid has no checkboxes or `Actions for track` menus. The Tracks panel says `Open a session to add tracks to it.`
- **Proof.** Record the flow (`verify-web.mjs record start collections/demo` … `record stop`) or capture `verify-web.mjs screenshot collections/panel-added`, `collections/library-selected`, `collections/saved-by-url`, and `collections/undo-offer`.

## Gotchas

- The grid needs the MUI X license key (`NEXT_PUBLIC_MUI_X_LICENSE_KEY` in `apps/web/.env.local`). Without it the grid shows MUI's watermark and Next.js shows `1 Issue` (MUI's license error), both expected locally.
- The rail's entries are buttons on the browser page and links elsewhere: use `find role link click --name "Browser" --exact` from the Collections page.
- A full load of `/collections` leaves no session open, so `Browser` shows `No session open`; open the session again from the `Session menu`.
- The notice's `Undo` lasts about six seconds and each harness command takes a second or more. Wait for the notice text, then click `Undo` in the very next command. The button's accessible name reads `UNDO` here, so `--exact "Undo"` misses it.
- Reloading the Collections page during an `Undo` offer sends the deletion as the page closes; the reloaded page can still list the deleted item until a second reload. Wait for the offer to end before reloading.
- A column's menu button only appears while its header is hovered: run `find role columnheader hover --name "Type" --exact`, then `find role button click --name "Type column menu" --exact`. Wait for the menu to finish opening before choosing an item; a click during its fade can miss.
- `cleanup` deletes only the run's sessions. Delete any collections the run created through the UI before cleanup, so the next run starts empty.
