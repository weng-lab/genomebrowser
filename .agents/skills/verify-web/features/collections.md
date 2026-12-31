# Tracks and collections

Open **Collections** in the rail to browse the **Tracks and collections** tree. From a session, **Add tracks** also offers **My collections**, **Library**, search across both, and **Browse all in Tracks and collections**. The Library is read-only. Signed-out users can browse it. A signed-in user can copy tracks into a personal collection.

## What to check

- In Storybook, open **Feedback → Notifications**. Choose **Show error with details** and expand **Details**. Move away and check that the line stays paused until you collapse the details. **Show information** has no disclosure.
- Create two collections in quick succession. Their notifications stack at the bottom right. Hover one or tab to its dismiss button. Its countdown line pauses while the other card expires. Move away or tab out to resume. Switch to Settings while a notification is visible. It should keep counting down there. Check that dismissing an older notification leaves the newer one in place.
- While a collection confirmation is visible, open **Add collection** again. Tab from **Cancel** to **Dismiss notification**. Press Escape to dismiss only the confirmation. The dialog should stay open.
- Switch **Assembly** above the tree between Human (GRCh38/hg38) and Mouse (GRCm38/mm10). Check the **Assembly** column in My collections, Library and their track tables. Use **Manage columns** to hide and show it in a track table. Older metadata named Assembly appears as **Assembly (metadata)** and can be renamed. Open a collection link in the other assembly and reload. Its assembly should stay selected and the page should explain why those tracks cannot be added to the open session.
- Save a mouse track from a human session. Check that the offer to undo the save and the confirmation after **Undo** both say **mm10**. Confirm the mouse collection is empty afterward.
- In **Add tracks**, check the assembly in both tabs. With a session open the panel shows the assembly once above the search field. With no session open use the assembly selector to browse either catalog.
- Expand **Library** → **Gene Annotations** → **GENCODE**. The hg38 releases are v50, v49, v48, v47, v46, v40 and v29. For mm10 expand vM25. Each release offers Basic and Comprehensive. Use `--live` to add a track and check the saved view after reload.

- Check that Add tracks cards match the Collections icons (inbox for My custom tracks, star for Default tracks, layers for other collections, outlined when empty).
- Narrow the **Selection** toolbar until the action labels collapse to icons. Hover or focus an icon to see its name immediately. Only the hovered icon should show a tooltip, including disabled actions, and clicking should dismiss it.
- **My custom tracks** receives custom files by default. **Default tracks** supplies copies for new sessions in that assembly. These built-in collections cannot be deleted or renamed. Compare a new session with one created before an edit.
- **Add collection** starts empty. A row menu or a selection can copy to **New collection…**. Try copying from the Library and moving between personal collections. Check that a copy leaves the source intact.
- Use the **In session** column, the selection bar or an **Add tracks** card. Compare adding a track, removing it, undoing, and switching versions of one file. A collection edit can leave a different version in the session. Check both versions after reload before deciding which to keep.
- Double click a cell or expand a row. Change the file, track type, metadata or display settings. Check edits made just before leaving. When a change is refused, look for **Not saved**, retry or revert, and confirm that navigating away warns about the draft.
- Select multiple tracks and change a shared setting. Try grouping from a column menu, a filtered sort, dragging rows, and saving the visible order. Change a metadata field's name and check its values in the other rows. Watch for stale selection or focus jumping as rows move.
- Removing a track and deleting a collection both offer **Undo**. **Recently deleted** at `/collections/trash` offers **Restore** or **Delete forever**. Check recovered contents after reload. Existing session copies survive deleting the source collection. Open an mm10 collection from Add tracks with no session. Delete it, check that My collections stays on mm10, and use Undo to reopen it. Reload a direct link and check the same collection opens.

## Live data

Use `--live` to inspect real Library rendering. In hg38 try **Gene Annotations** → **MANE** around `chr1:45,320,001-45,370,000` for MUTYH. Add all tracks in **NCBI RefSeq** or **Problematic Regions** to check the resulting set, labels and bracket. Look for duplicates if one member was already in the session.

In an mm10 session, open **Add tracks** → **Library** → **Repeats and Genome Quality** → **Repeat Annotations**. Add **RepeatMasker** and go to `chr1:2,997,001-3,010,000`. Hover over **L1MdFanc_I** near `chr1:3,000,001` in **Standard annotations**. In track settings, switch **Annotation view** to **Joined repeats**. Check that the three aligned fragments appear together and the tooltip reports 11.3% divergence. Reload and check that the session still shows **Joined repeats**.
