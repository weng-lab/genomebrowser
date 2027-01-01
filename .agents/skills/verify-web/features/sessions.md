# Sessions

Use the session menu beside the title on any page, or open **Sessions** in the left rail. Both offer **New session**. The panel also searches by name or assembly. The title button renames the current session. Enter saves and Escape cancels.

## What to check

- Block session creation on Collections. Look for one error at the bottom right. Switch to Settings and Browser before the eight seconds run out. The error follows you without restarting its countdown. Retry with requests allowed and check that the error clears.
- When a save fails, **Close without saving** is available on every page. Open **Add custom tracks** before a save fails. Check that the error is announced and you can tab to **Close without saving** while the dialog stays open. A conflict also offers **Save over it**.
- With AI Assist open, minimize a save warning and check that **Send** is reachable. Edit again. The old error should stay quiet while saving. If the save fails again, the warning stays minimized until you choose **Show error**. A successful save clears it.
- Choose **Human (GRCh38/hg38)** or **Mouse (GRCm38/mm10)** in both new-session forms. Check the assembly in the session list and the starting region after reopening. With untouched defaults, hg38 starts with GENCODE 50 basic and Human cCREs. With `--live`, mm10 starts with GENCODE M25 basic and Mouse cCREs.
- New sessions start with Coordinates and copies of the assembly's **Default tracks** in collection order. Editing the defaults affects future sessions. Older sessions keep their tracks and saved settings.
- A row opens the session. Opening from Settings or Collections keeps that page. Reloading a page without a session ID restores the tab's last session. Try a fresh tab and an explicit session URL separately.
- Open **Actions for session** on the current row. **Save a copy** and the red **Delete** start at the same text inset as **Rename** and **Delete collection** in Collections. Check the current session still has its checkmark. Arrow down to **Delete**, then press Escape to return focus to the row button.
- **Save a copy** opens a separate editable session. Try a change on the copy and check the original. Delete from the row menu and check **Undo**. **Delete all sessions** asks first and can keep the current session when there are others.
- Open the same URL in two tabs. Rename, pan or edit a track in one. The other updates without a reload. An edit from the second tab should survive reopening both. Only one tab can run remote browser tools.
- Sign out with work pending. Watch for save or discard choices. A signed-out user sees the sign-in prompt and cannot reopen private data. Use a live test account for actual sign-in and profile management.

For grouping, drag, visibility and the last remaining member of a set, see [Manage tracks](manage-tracks.md).
