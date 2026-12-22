# Add custom tracks

Add custom tracks lets a user paste or upload hosted BigWig, BigBed, BigGenePred, or BAM URLs (or UCSC track lines, or a table of tracks from a spreadsheet), review and edit inferred titles, types, colors, visibility, and metadata, see clear errors for unsupported or unreachable files, and add validated tracks to the open session.

## Sub-features

- `add-tracks-parse-errors` rejects empty input, non-HTTP(S) URLs, or malformed UCSC track lines with per-line error messages before review.
- `add-tracks-review` parses valid URLs or track lines into editable rows showing inferred title, type, color, and metadata fields.
- `add-tracks-table` reads cells pasted from a spreadsheet, an uploaded `.tsv` or `.csv`, or the first sheet of an uploaded Excel `.xlsx` workbook as a table: the first row names the columns, starting with `URL`, and other columns become metadata fields typed by a `(text)`, `(number)`, or `(true/false)` ending. Each row becomes an editable review row.
- `add-tracks-templates` links a blank spreadsheet template and an example with tracks filled in. Each workbook has a sheet that explains the columns, and the example uploads as five reviewable tracks.
- `add-tracks-table-errors` lists cells that can't be read by spreadsheet row (`Row <n>: …`), and rejects a table whose first row has no `URL` column, repeats a column, or leaves a column with values unnamed, before review.
- `add-tracks-validation-failure` checks remote files when adding, adds none if any file fails, and shows the failure reason on the failing row with a `Remove <n> failed row(s)` action.
- `add-tracks-library-only` directs users to **Library → Repeats and Genome Quality → Problematic Regions** when they try to add either official UCSC Problematic Regions BigBed URL through the custom dialog. The failing row links to its curated entry on the Collections page.
- `add-tracks-success` adds valid remote tracks to the browser, renders them below existing tracks, and persists them in the saved session.

## How to get to it (user POV)

- Open a session at `/browser/<id>`, click `Add tracks` in the left rail to show the Add tracks panel, and click `Add custom tracks`.
- Paste one or more URLs or UCSC track lines into `URLs, track lines, or spreadsheet cells`, or click `Upload a file` to load a `.txt`, `.tsv`, `.csv`, or `.xlsx` file.
- Copy cells from a spreadsheet, with its header row, and paste them into the same box.
- Download the `template` or the `example with tracks filled in` from the links under the dialog's instructions, fill it in, and upload it.
- Click `Review`, adjust any row fields (`URL`, `Title`, `Type`, `Visibility`, `Color`, `BED columns` / `BAI index URL`, metadata), and click `Add <n> track(s)`.

## Driving it with verify-web

Preconditions:

- `@weng-lab/web` is healthy (`verify-web.mjs doctor` passes) and a fresh `hg38` session is open at `/browser/<id>`.
- Outbound HTTPS access to `downloads.wenglab.org` (or a reachable test BigWig/BigBed URL) is available for the success path.

- **Open dialog and check invalid input.** Click `Add tracks` in the rail (`verify-web.mjs browser find role button click --name "Add tracks" --exact`), then `Add custom tracks` (`verify-web.mjs browser find role button click --name "Add custom tracks"`). Confirm the `Add custom tracks` dialog opens with `Review` disabled while empty. Paste an unsupported plain-text BED URL (`verify-web.mjs browser find role textbox fill --name "URLs, track lines, or spreadsheet cells" "https://example.test/sample.bed"`) and click `verify-web.mjs browser find role button click --name "Review"`. Click `Add 1 track` (`verify-web.mjs browser find role button click --name "Add 1 track"`). Confirm the dialog stays open, the row displays an `UNSUPPORTED_FORMAT` / `bedToBigBed` error, and `Remove 1 failed row` appears.
- **Return to text and review a valid track.** Click `verify-web.mjs browser find role button click --name "Back to text"`. Paste a real BigBed URL (for example the known Weng Lab cCRE BigBed `https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed`): `verify-web.mjs browser find role textbox fill --name "URLs, track lines, or spreadsheet cells" "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed"`. Click `verify-web.mjs browser find role button click --name "Review"`. Confirm one row labeled `Track 1` appears with inferred type `From the URL: BigBed` and editable `Title`.
- **Review a pasted table.** Click `verify-web.mjs browser find role button click --name "Back to text"`. Fill the box with tab-separated cells, as a spreadsheet copies them, with a value that isn't a number: `verify-web.mjs browser find role textbox fill --name "URLs, track lines, or spreadsheet cells" $'URL\tTitle\tReplicate (number)\nhttps://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed\tTable cCREs\ttwo'`, then click `Review`. Confirm the list `Rows that can't be added` shows `Row 2: Replicate "two" is not a number.` Fill the box again with `2` in place of `two` and click `Review`. Confirm one row titled `Table cCREs` appears, with a `Replicate` metadata field of type Number holding `2`.
- **Customize title and add.** Update the row title (`verify-web.mjs browser find role textbox fill --name "Title" "Verify Custom cCREs"`), then click `verify-web.mjs browser find role button click --name "Add 1 track"`. The button briefly reads `Checking files…`, then the dialog closes once file headers validate.
- **Confirm rendering and persistence.** Wait for `All changes saved` (`verify-web.mjs browser wait --text "All changes saved"`) and track loading (`verify-web.mjs browser wait --fn "!document.querySelector('[role=\"progressbar\"], svg animateTransform[type=\"rotate\"]')"`). Confirm `Verify Custom cCREs` appears in the browser tracks and that session track count increased by 1 in `Session details` (or after reloading the page).
- **Check the template links.** Reopen the dialog (`verify-web.mjs browser find role button click --name "Add custom tracks"`) and capture it: `verify-web.mjs snapshot add-tracks/templates`. Confirm links named `template` and `example with tracks filled in`, pointing to `/templates/genome-browser-tracks-template.xlsx` and `/templates/genome-browser-tracks-example.xlsx`, and that each downloads: `curl -s -o /dev/null -w '%{http_code}' <baseUrl>/templates/genome-browser-tracks-example.xlsx` prints `200`.
- **Check a Library-only UCSC URL.** Open the dialog with `verify-web.mjs browser find role button click --name "Add custom tracks"`. Run `verify-web.mjs browser find role textbox fill --name "URLs, track lines, or spreadsheet cells" "https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/encBlacklist.bb"`, click `Review` with `verify-web.mjs browser find role button click --name "Review" --exact`, then run `verify-web.mjs browser find role button click --name "Add 1 track" --exact`. Run `verify-web.mjs browser wait --text "Add ENCODE Blacklist V2 from Library → Repeats and Genome Quality → Problematic Regions."` and confirm the message appears on the row. Confirm `Open ENCODE Blacklist V2 in Library` links to `/collections/library/repeats-genome-quality/problematic` and opens in another tab. The dialog remains open and the session gains no track. Click `Back to text` and repeat with `https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/grcExclusions.bb`.
- **Proof.** Capture screenshots of the review error state and the browser after adding the custom track: `verify-web.mjs screenshot add-tracks/validation-error`, `verify-web.mjs screenshot add-tracks/added`, and `verify-web.mjs snapshot add-tracks/added`.

## Gotchas

- Adding tracks is atomic: if any row in a batch fails validation, zero tracks are added until the failing row is fixed or removed.
- BigBed rows inspect the remote file's header after typing pauses briefly to populate `BED columns` (`From the file's header: <preset>`). Wait briefly if asserting that label.
- Closing the dialog while `Checking files…` is active cancels the check and adds nothing.
- Text is read as a table only when its first line holds a tab, as copied spreadsheet cells do, or is just `URL`. Cells separated by spaces are read as URLs or track lines.
- Table rows are numbered as the spreadsheet numbers them: the header is row 1, and blank rows count.
- An `.xlsx` upload reads only the first sheet, and each formula gives the result the spreadsheet last saved.
- Uploading the example adds GRCh38 tracks hosted on `downloads.wenglab.org` and `users.wenglab.org`, so both must be reachable.
- If `downloads.wenglab.org` is unreachable from the test environment, report `add-tracks-success` as blocked by network reachability rather than weakening the file check.
