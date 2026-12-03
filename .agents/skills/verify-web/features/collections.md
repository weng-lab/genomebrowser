# Tracks and collections

Tracks and collections lets a signed-in user keep their own tracks ("My tracks"), group them and Library tracks into named collections, and add any of them to the open session or another saved session. The **Collections** page (`/collections`) browses and manages them; the browser's **Tracks** left panel adds them to the open session in one click. The Library holds read-only curated collections that everyone can browse, signed in or not. The Tracks panel is a temporary design until the final one lands.

## Sub-features

- `collections-browse` shows a `Tracks and collections` tree on the Collections page: `My tracks` with each collection and `Ungrouped` (saved tracks in no collection), then `Library` with its collections. Choosing one lists its tracks, or collections for `My tracks`, in a table with search and sort.
- `collections-save-by-url` saves tracks from URLs, track lines, or spreadsheet cells through `Add tracks` on `My tracks` or one of the user's collections; inside a collection, the saved tracks join it.
- `collections-create` creates a collection from `Add collection`, or from selected tracks with `Create collection`; `Add to collection` adds selected tracks to an existing one, where a check marks collections that already have them all (choosing it removes them).
- `collections-add-to-session` adds selected tracks, a track's row menu, or a whole collection (its row menu) to the open session (`Add to current session`), any saved session (`Add to session`), or a new one (`Start new session`). Tracks the session already has are skipped and the notice says how many. The header's `Session` picker chooses which session is open.
- `collections-remove-undo` removes tracks from a collection (`Remove from this collection`) with `Undo` in the notice at the bottom left.
- `collections-delete` deletes a collection (its tracks stay) or the user's own tracks after confirmation; a deleted track also leaves every collection and every saved session. `Undo` is offered for about six seconds, and the deletion goes through when the offer ends. Library tracks cannot be deleted.
- `tracks-panel` lists the user's collections and the Library in the browser's `Tracks` left panel. Each track has an add button that turns into a check once the open session has it; the check removes it. Each collection has an add-all button. `Search tracks` filters every group. `Manage tracks and collections` goes to the Collections page.
- `collections-signed-out` shows only the Library on the Collections page and in the Tracks panel, with every add, create, and delete action unavailable.

## How to get to it (user POV)

- Click `Collections` in the left rail, or `Manage tracks and collections` at the bottom of the browser's Tracks panel.
- On the browser, click `Tracks` in the left rail to show the Tracks panel (from another page, `Tracks` goes to the browser with the panel shown).
- On the Collections page, choose a tree entry, select rows with their checkboxes (`Select <name>`, `Select all`) for the selection bar, or open a row's `Actions for track <name>` / `Actions for collection <name>` menu. A collection's own `Actions for collection <name>` button beside its title offers Rename and Delete collection.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes, signed in) and an `hg38` session is open at `/browser/<id>` (create one as in [Sessions](./sessions.md)). The test user starts with no saved tracks or collections.

- **Add from the Tracks panel.** Run `verify-web.mjs browser find role button click --name "Tracks" --exact`, wait for `ENCODE aggregate signals`, and expand it (`verify-web.mjs browser find role button click --name "ENCODE aggregate signals"`). Click `verify-web.mjs browser find role button click --name "Add Aggregate DNase, all ENCODE biosamples to the session" --exact`. The notice reads `Added Aggregate DNase, all ENCODE biosamples to <session>`, the track renders, the row's button becomes `Remove Aggregate DNase, all ENCODE biosamples from the session`, and `All changes saved` appears. Click `Add Reference annotations to the session` (`--exact`); the notice reads `Added 3 tracks to <session>`.
- **Browse the Library and create a collection.** Click `Manage tracks and collections` (`verify-web.mjs browser find role link click --name "Manage tracks and collections"`), then `verify-web.mjs browser find role button click --name "ENCODE aggregate signals 5"`. Check two rows (`verify-web.mjs browser find role checkbox click --name "Select Aggregate ATAC, all ENCODE biosamples"`, likewise H3K27ac); the bar reads `2 tracks selected` with `Delete` disabled. Click `Create collection`, fill `verify-web.mjs browser find role textbox fill --name "Collection name" "Favorite signals"`, and click the dialog's `Create collection`. `Favorite signals 2` appears under `My tracks` in the tree.
- **Save a track by URL into the collection.** Click `Favorite signals 2`, then `Add tracks`. Fill `URLs, track lines, or spreadsheet cells` with `track type=bigWig name="My DNase copy" bigDataUrl=https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw`, click `Review`, then `Add 1 track`. The notice reads `Added My DNase copy to Favorite signals`, the table lists it with Source `My tracks`, and the tree shows `My tracks 1` and `Favorite signals 3`.
- **Add a collection to the open session.** Check `Select all` and click `Add to current session`. The notice reads `Added 3 tracks to <session>` (or says how many were already there).
- **Remove and undo.** Open `Actions for track Aggregate H3K27ac, all ENCODE biosamples` (`--exact`), click `Remove from this collection`, wait for `Removed Aggregate H3K27ac`, and click `Undo` without `--exact` (`verify-web.mjs browser find role button click --name "Undo"`). The notice reads `Restored` and the track is listed again.
- **Delete a saved track everywhere.** Open `Actions for track My DNase copy` (`--exact`), click `Delete track`, and confirm `Delete` in `Delete My DNase copy?`. The track disappears at once; wait for the offer to end (`verify-web.mjs browser wait --fn "!document.body.innerText.includes('Deleted My DNase copy')"` after first waiting for that text). Go to the browser with `Browser` in the rail: the session no longer shows `My DNase copy`; reload and confirm it stays gone.
- **Delete the collection.** Open `Actions for collection Favorite signals` (`--exact`), click `Delete collection`, and confirm. Wait for `Deleted Favorite signals`, then for it to disappear, then reload: the tree shows no `Favorite signals`, and its tracks are still in the Library.
- **Signed out.** Launch with `--signed-out` and click `Collections`. The tree lists only `Library`, the page opens on the Library, and selecting a track leaves every add and create action disabled. The Tracks panel says `Open a session to add tracks to it.`
- **Proof.** Record the flow (`verify-web.mjs record start collections/demo` … `record stop`) or capture `verify-web.mjs screenshot collections/panel-added`, `collections/library-selected`, `collections/saved-by-url`, and `collections/undo-offer`.

## Gotchas

- The notice's `Undo` lasts about six seconds and each harness command takes a second or more. Wait for the notice text, then click `Undo` in the very next command. The button's accessible name reads `UNDO` here, so `--exact "Undo"` misses it.
- Reloading the Collections page during an `Undo` offer sends the deletion as the page closes; the reloaded page can still list the deleted item until a second reload. Wait for the offer to end before reloading.
- A full reload of `/collections` leaves no session open; choose one in the header's `Session` picker before `Add to current session`.
- `cleanup` deletes only the run's sessions. Delete any collections and saved tracks the run created through the UI before cleanup, so the next run starts empty.
