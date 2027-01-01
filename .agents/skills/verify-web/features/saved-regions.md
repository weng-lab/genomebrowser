# Saved regions and groups

In an open session, **Browser** in the rail opens the left panel. **Add region** saves the current view or accepts **Add by coordinates or gene**. Select a saved row to navigate. Its actions menu edits, groups, hides or deletes it.

## What to check

- Try `chr12:53,380,001-53,395,000`, a reversed range, or a three-column BED row. Display coordinates start at one and include the end. BED starts at zero and excludes the end. Local gene suggestions include SOX2. A gene supplies the name when the name is blank.
- In **Add group**, check that **Group name (optional)** stays visible after typing and a blank name uses the suggestion. Tab to **Cancel** before **Create group**. Check the same order before **Add current region** and **Apply** when adding a region.
- **Add group** can collect existing rows. Change the color, collapse the group, then hide its highlights. Reopen and navigate to a hidden member. Compare the bookmark, toolbar and drawing, especially with overlapping intervals.
- Move the focused row to a group, ungroup it or delete a neighbor. Check where keyboard focus lands. Cancel a group or bulk deletion before confirming one on disposable data.
- While a submenu, gene suggestion list, color picker or confirmation is open, let an agent take control. Reclaiming control must leave the old overlay closed and its pending action unapplied.
