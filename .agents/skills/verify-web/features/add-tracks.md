# Add custom tracks

Use **Add tracks** in the left rail of an open browser session, then **Add custom tracks**. The Collections page also offers **Add tracks**. The entry point determines whether the session or a collection is selected in the final step. You can choose both.

## Local examples

Paste these URLs one per line. At `chr1:1-100` the BigWig has a negative value and the BigBed contains an interval named alpha.

```text
https://data.example.test/signal.bw
https://data.example.test/peaks.bb
```

[The workbook](../../../../apps/web/test/fixtures/tracks.xlsx) uses the same two files. Try a pasted table, a CSV, TSV or Excel upload, or a UCSC track line. The first sheet's header starts with URL. Optional metadata suffixes include `(text)`, `(number)` and `(true/false)`. The dialog also links a blank template and an example.

## What to check

- Mix valid and invalid input. Check reported line or spreadsheet row numbers, blank rows and missing columns. Correct one row under a filter and check the count that can continue. Retrying a failed file should leave other edits intact.
- Edit a cell with the pencil or double click. Try Enter, Escape, undo while typing, and moving straight to the next row. Expand a row to check settings, files and metadata. Changing type can change which files and settings apply.
- Select several rows. Check bulk color, height, display and field changes, including types that can only take part of the edit. Try adding, renaming and removing a field, then sorting and filtering the edited values.
- For real multi-file data use `--live`. Named files include `index` for BAM, `twoBit` for dynseq and methylC channels such as `cpgPlus`. A hosted file needs byte ranges and cross-origin access. Some curated URLs direct users to Problematic Regions or gnomAD in the Library.
- Compare ready rows to the confirmation list. Check new and existing collection destinations, repeated URLs and the session's capacity. Reopen both destinations after a combined save and look for missing tracks or duplicate additions.
