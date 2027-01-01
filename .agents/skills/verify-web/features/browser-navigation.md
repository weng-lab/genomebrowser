# Browser navigation and image export

Open a session in **Browser**. Click the coordinates to search. Type a range and press Enter or click **Go to search result**. Picking a suggestion navigates immediately. Use **Copy current region** to check the displayed locus. Pan and zoom magnitudes sit between the toolbar buttons.

## Regions and tracks

- Try `chrx:101-200` on hg38, then a malformed range like `chr12:1,2-500`. Check that the first goes to chrX and the second keeps the text and error in the box. For a name, wait for suggestions before using Enter or **Go to search result** to pick the top match. Reload to check the saved region.
- Compare the ruler, label, copied coordinates and underlying tracks after a pan, zoom or drag. Try a chromosome edge. The local session shows a Demo transcript and seven cCREs on chr12. Use SOX2 for gene search or the [sample files](add-tracks.md) on chr1.
- Select a feature to open its details. Check keyboard activation where available. Move to another locus, change the data source or remove the track and look for stale details. Check that hints disappear on Escape, menu opening, scrolling and resize.
- With live data, try a gene, rsID and cCRE accession. In a session containing dbSNP, try `rs429358` at `chr19:44,908,500-44,909,500`. ClinVar needs a session with that track. Compare wide-view density with individual variants and try more than one consequence filter. Report unavailable datasets explicitly.
- Open **Settings for** a track from its controls, or **Actions for track** on short tracks. Change its title and check both the tab and the drawing after reopening. For ordering and sorting see [Manage tracks](manage-tracks.md).

## Panels

Use **Hide** and **Show** on each side, drag the interior separator or focus it and use arrows, Home or End. Switch pages mid-task. Check that the center remains usable, releasing a drag restores text selection and the right panel's width survives a reload. Try reduced motion and a narrow viewport. Shortcuts must leave text input alone.

## Export

**Download** opens **Download image** in the right panel. Wait for loaded tracks. Choose SVG or PNG and change the title and ruler options. Check that the compact **Download SVG** or **Download PNG** button keeps its icon. Activate it with the keyboard. The download starts immediately, focus stays on the button and the panel stays open. Open the actual download and compare its locus, features, text, colors and scale to the workspace. Check negative signal and the last visible interval near the edge. A filename or enabled button alone cannot establish that the data rendered.
