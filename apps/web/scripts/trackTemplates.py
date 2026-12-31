# /// script
# requires-python = ">=3.9"
# dependencies = ["openpyxl>=3.1"]
# ///
"""Writes the Add tracks dialog's spreadsheet template and filled-in example.

Run `pnpm web templates`, which runs `uv run scripts/trackTemplates.py` and writes both
workbooks to `public/templates`. Edit the example's tracks, the header notes, and the guide
text below, then run it again and commit the workbooks with this script.

The column names, type names, dropdown values, and the 50-track limit here follow the app:
the table reader in `features/browser/trackTable.ts`, the lists in `urlTrackTypes.ts`, and
`maxSessionTracks`. `test/tracks/trackTemplates.test.ts` reads both workbooks back with the reader
and checks each dropdown against those lists, so a value that drifts fails the tests.
"""

import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

FONT = "Arial"
SETTINGS_FILL = PatternFill("solid", start_color="E8EAED")
METADATA_FILL = PatternFill("solid", start_color="DCE9F7")
# A session holds at most 50 tracks, so only that many track rows get dropdowns and text formatting.
TRACK_ROWS = 50

TYPES = ["Signal", "Base scores (dynseq)", "Methylation (methylC)", "Regions", "Genes (bigGenePred)",
         "cCREs", "Alignments"]
VISIBILITIES = ["dense", "squish", "pack", "full"]
BED_COLUMNS = ["bed3", "bed4", "bed5", "bed6", "bed9"]

# The track's own settings, in columns A to I: header, width, note, dropdown values.
SETTINGS = [
    ("URL", 70, "Required. The file's public URL. A track that reads several files names the others "
     "after it, such as twoBit=URL for dynseq; methylC names each of its files, such as "
     "cpgPlus=URL cpgMinus=URL.", None),
    ("Assembly", 14, "Required. The assembly of this track, hg38 or mm10.", ["hg38", "mm10"]),
    ("Title", 42, "The track's name. Blank uses the file name.", None),
    ("Track type", 24, "What the track shows. Blank picks the type from the files named, then from the file "
     "extension: Signal for BigWig, Regions for BigBed, and Alignments for BAM. Gene and cCRE files "
     "are BigBed too, and dynseq files BigWig, so choose their type.",
     TYPES),
    ("Visibility", 12, "dense, squish, pack, or full. Blank uses the type's default display.",
     VISIBILITIES),
    ("Color", 11, "#RRGGBB or R,G,B. Blank uses the type's default color. MethylC takes a color per "
     "channel instead, such as cpg=#648bd8 depth=#525252.", None),
    ("Height", 9, "In pixels. Blank uses the type's default height. BAM sizes itself from its "
     "sections.", None),
    ("BED columns", 14, "Regions only. Blank reads the columns from the file's header.", BED_COLUMNS),
    ("BAI index URL", 42, "Alignments only. Blank uses the BAM URL with .bai added.", None),
]

# What each metadata type ending makes a field hold.
METADATA_TYPES = {
    "text": "text",
    "number": "a number, which sorts as a number",
    "true/false": "TRUE or FALSE",
}

# The note on the template's first empty header, where metadata columns start.
METADATA_START_NOTE = (
    "Add metadata fields from this column on, one column each, such as Assay (text), "
    "Replicate (number), or Treated (true/false)."
)

GUIDE_INTRO = [
    "Put your tracks on the first sheet, Tracks. The browser reads only that sheet and ignores this one.",
    "Row 1 names the columns, and each row below it is one track. Blank rows are skipped.",
    "In Add tracks, upload this file, or a .csv or .tsv export of it, or copy the cells and paste them.",
]

# Column, header, required, what to enter, example. A row with only a column is a section heading.
GUIDE_TABLE = [
    ("Track settings",),
    ("A", "URL", "Yes", "The file's public URL: a BigWig, BigBed, or BAM file. A track "
     "that reads more files names each other one as name=URL after it, separated by spaces, commas, "
     "or line breaks: see Tracks with several files below.",
     "https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw"),
    ("B", "Assembly", "Yes", "The reference assembly of the track, hg38 or mm10.", "hg38"),
    ("C", "Title", "No", "The track's name. Blank uses the file name without its extension.",
     "Aggregate DNase, all ENCODE biosamples"),
    ("D", "Track type", "No", "What the track shows. BigWig files: Signal, Base scores (dynseq), or "
     "Methylation (methylC). BigBed files: Regions, Genes (bigGenePred), or cCREs. BAM files: "
     "Alignments. Blank picks the type from the files named, such as methylC's, then from the file "
     "extension: Signal for .bigWig or .bw, Regions for .bigBed or .bb, and Alignments for .bam.", "Genes (bigGenePred)"),
    ("E", "Visibility", "No", "dense, squish, pack, or full. Each type shows the nearest display it "
     "has. Blank uses the type's default.", "full"),
    ("F", "Color", "No", "#RRGGBB or R,G,B. Blank uses the type's default color. cCREs and BAM reads "
     "keep their own colors.", "#06da93"),
    ("F", "Color", "No", "MethylC: a color per channel, as name=color separated by spaces, from cpg, "
     "chg, chh, and depth (read depth). A channel left out keeps its own color.",
     "cpg=#648bd8 depth=82,82,82"),
    ("G", "Height", "No", "In pixels. Blank uses the type's default height. The types for BigWig files "
     "take at least 20. Those for BigBed files keep their number of rows, which grow with it. "
     "BAM sizes itself from its sections and ignores it.", "100"),
    ("H", "BED columns", "No", "Regions only: bed3, bed4, bed5, bed6, or bed9. Blank reads the columns "
     "from the file's header.", "bed6"),
    ("I", "BAI index URL", "No", "Alignments only: the index file's URL, as index=URL in URL. Blank uses "
     "the BAM URL with .bai added.", "Leave blank unless the index is somewhere else."),
    ("Tracks with several files",),
    ("A", "URL", "", "BAM: index=URL, the BAI index, and twoBit=URL, a 2bit reference that shows "
     "mismatches. Dynseq: twoBit=URL, the reference whose letters it draws; blank uses the assembly’s UCSC reference.",
     "https://data.example.org/scores.bw twoBit=https://data.example.org/hg38.2bit"),
    ("A", "URL", "", "MethylC has no main file: name each BigWig you have, at least one, from "
     "cpgPlus, cpgMinus, chgPlus, chgMinus, chhPlus, chhMinus, depthPlus, and depthMinus (CpG, CHG, "
     "CHH, and read depth, by strand).", "cpgPlus=https://data.example.org/cpg.plus.bw "
     "cpgMinus=https://data.example.org/cpg.minus.bw"),
    ("Metadata fields",),
    *[
        ("I onward", f"Name ({ending})", "No", f"A metadata field named Name, holding {holds}.", example)
        for (ending, holds), example in zip(
            METADATA_TYPES.items(),
            ["Assay (text): DNase-seq", "Priority (number): 3", "Histone mark (true/false): TRUE"],
        )
    ],
]

GUIDE_NOTES = [
    "Add one column for each metadata field, from column J on. A header without a type ending, "
    "such as Assay, holds text.",
    "URL and Assembly are required. A blank cell uses the browser's default for that track, and leaves a "
    "metadata field off it.",
    "A session holds at most 50 tracks. Uploaded files can be at most 1 MB.",
]

# The example's metadata columns, after the settings: header and width.
EXAMPLE_METADATA = [("Assay (text)", 16), ("Histone mark (true/false)", 24), ("Priority (number)", 17)]
UCSC_HG38 = "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit"
GIAB_HG002 = (
    "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/data/AshkenazimTrio/HG002_NA24385_son/"
    "NIST_HiSeq_HG002_Homogeneity-10953946/NHGRI_Illumina300X_AJtrio_novoalign_bams/HG002.GRCh38.60x.1.bam"
)
# GRCh38 files that show each type and setting: ones the app already uses (features/browser/
# assemblies.ts, the create template's default-tracks.json, and the Library's ENCODE, DGV, and MOHD
# WGBS collections), UCSC's phyloP conservation, and Genome in a Bottle's HG002 reads, by header.
# A missing header leaves its cell blank.
EXAMPLE_TRACKS = [
    {
        "URL": "https://users.wenglab.org/niship/gencodefiles/human.gencode.v50.basic.annotation.bb",
        "Title": "GENCODE 50 basic",
        "Track type": "Genes (bigGenePred)",
        "Visibility": "pack",
        "Assay (text)": "Annotation",
        "Priority (number)": 1,
    },
    {
        "URL": "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed",
        "Title": "Human cCREs",
        "Track type": "cCREs",
        "Visibility": "dense",
        "Assay (text)": "Annotation",
        "Priority (number)": 2,
    },
    {
        # The type comes from the extension, and the file's own colors (itemRgb) from bed9.
        "URL": "https://downloads.wenglab.org/ChIP_ENCSR000AMP-ENCSR000AMO-ENCSR000APV-ENCSR000DUD-ENCSR000DUE-ENCSR000ATD.bigBed",
        "Title": "ChromHMM states, HepG2",
        "Visibility": "dense",
        "Height": 20,
        "BED columns": "bed9",
        "Assay (text)": "ChromHMM",
        "Priority (number)": 3,
    },
    {
        # bed6 leaves out the file's colors, so the track's color fills every feature.
        "URL": "https://hgdownload.soe.ucsc.edu/gbdb/hg38/dgv/dgvGold.bb",
        "Title": "DGV Gold Standard Variants",
        "Track type": "Regions",
        "Visibility": "squish",
        "Color": "128,0,128",
        "BED columns": "bed6",
        "Assay (text)": "Structural variants",
        "Priority (number)": 4,
    },
    {
        "URL": "https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw",
        "Title": "Aggregate DNase, all ENCODE biosamples",
        "Visibility": "full",
        "Color": "#06da93",
        "Height": 100,
        "Assay (text)": "DNase-seq",
        "Histone mark (true/false)": False,
        "Priority (number)": 5,
    },
    {
        "URL": "https://downloads.wenglab.org/H3K4me3_All_ENCODE_MAR20_2024_merged.bw",
        "Title": "Aggregate H3K4me3, all ENCODE biosamples",
        "Visibility": "full",
        "Color": "#ff0000",
        "Assay (text)": "ChIP-seq",
        "Histone mark (true/false)": True,
        "Priority (number)": 6,
    },
    {
        "URL": "https://downloads.wenglab.org/H3K27ac_All_ENCODE_MAR20_2024_merged.bw",
        "Title": "Aggregate H3K27ac, all ENCODE biosamples",
        "Visibility": "dense",
        "Color": "255,205,0",
        "Assay (text)": "ChIP-seq",
        "Histone mark (true/false)": True,
        "Priority (number)": 7,
    },
    {
        # The 2bit reference is the one dynseq uses when none is named, named here to show how.
        "URL": "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/phyloP100way/hg38.phyloP100way.bw\n"
        f"twoBit={UCSC_HG38}",
        "Title": "phyloP conservation, 100 vertebrates",
        "Track type": "Base scores (dynseq)",
        "Assay (text)": "Conservation",
        "Priority (number)": 8,
    },
    {
        "URL": "\n".join(
            f"{name}=https://downloads.mohdconsortium.org/1_WGBS/MOHD_EB100001/MOHD_EB100001_{file}_GRCh38_v0.bigWig"
            for name, file in [
                ("cpgPlus", "DNAme-CpG-plus"),
                ("cpgMinus", "DNAme-CpG-minus"),
                ("depthPlus", "coverage-plus"),
                ("depthMinus", "coverage-minus"),
            ]
        ),
        "Title": "WGBS MOHD_EB100001",
        "Track type": "Methylation (methylC)",
        "Height": 120,
        "Color": "cpg=#2266aa depth=#9e9e9e",
        "Assay (text)": "WGBS",
        "Histone mark (true/false)": False,
        "Priority (number)": 9,
    },
    {
        # No title, so the track takes the file's name. The index is the BAM URL with .bai added,
        # which a blank cell would also give, and the reference shows mismatches in the reads.
        "URL": f"{GIAB_HG002}\ntwoBit={UCSC_HG38}",
        "Visibility": "squish",
        "BAI index URL": f"{GIAB_HG002}.bai",
        "Assay (text)": "WGS",
        "Priority (number)": 10,
    },
]


def font(bold=False, size=10):
    return Font(name=FONT, size=size, bold=bold)


def metadata_note(header):
    """What a metadata header's type ending, or its lack of one, makes the field hold."""
    for ending, holds in METADATA_TYPES.items():
        if header.endswith(f"({ending})"):
            name = header[: -len(f"({ending})")].strip()
            return f"Metadata field {name}, holding {holds}."
    return f"Metadata field {header}, holding text."


def tracks_sheet(wb, metadata=()):
    ws = wb.active
    ws.title = "Tracks"
    columns = [(header, width, note, SETTINGS_FILL) for header, width, note, _ in SETTINGS]
    columns += [(header, width, metadata_note(header), METADATA_FILL) for header, width in metadata]
    for index, (header, width, note, fill) in enumerate(columns, start=1):
        cell = ws.cell(row=1, column=index, value=header)
        cell.font = font(bold=True)
        cell.fill = fill
        cell.comment = Comment(note, "Genome browser", width=260, height=90)
        ws.column_dimensions[cell.column_letter].width = width
    if not metadata:
        start = ws.cell(row=1, column=len(columns) + 1)
        start.comment = Comment(METADATA_START_NOTE, "Genome browser", width=260, height=90)
    # Text format on the settings, so spreadsheets don't reformat URLs or colors, and the same
    # font in the metadata columns and a few more.
    for row in range(2, TRACK_ROWS + 2):
        for index in range(1, len(columns) + 6):
            cell = ws.cell(row=row, column=index)
            cell.font = font()
            if index <= len(SETTINGS):
                cell.number_format = "@"
    for index, (header, _, _, values) in enumerate(SETTINGS, start=1):
        if not values:
            continue
        letter = ws.cell(row=1, column=index).column_letter
        # A warning, not a refusal: the reader also takes type IDs and UCSC's names.
        validation = DataValidation(
            type="list",
            formula1='"' + ",".join(values) + '"',
            allow_blank=header != "Assembly",
            showErrorMessage=True,
            errorStyle="warning",
            errorTitle=header,
            error="Choose one of: " + ", ".join(values) + ".",
        )
        validation.add(f"{letter}2:{letter}{TRACK_ROWS + 1}")
        ws.add_data_validation(validation)
    ws.freeze_panes = "A2"
    return ws, [header for header, *_ in columns]


def fill_tracks(ws, headers, tracks):
    for row, track in enumerate(tracks, start=2):
        unknown = set(track) - set(headers)
        assert not unknown, f"Example track {row - 1} names columns that aren't headers: {unknown}"
        for header, value in track.items():
            ws.cell(row=row, column=headers.index(header) + 1, value=value).font = font()


def guide_sheet(wb):
    ws = wb.create_sheet("How to fill this in")
    ws.cell(row=1, column=1, value="Adding tracks from a spreadsheet").font = font(bold=True, size=13)
    row = 3
    for line in GUIDE_INTRO:
        ws.cell(row=row, column=1, value=line).font = font()
        row += 1
    row += 1
    for index, values in enumerate(
        [("Column", "Header", "Required", "What to enter", "Example"), *GUIDE_TABLE]
    ):
        heading = len(values) == 1
        for column, value in enumerate(values, start=1):
            cell = ws.cell(row=row, column=column, value=value)
            cell.alignment = Alignment(wrap_text=not heading, vertical="top")
            cell.font = font(bold=index == 0 or heading)
            if index == 0:
                cell.fill = SETTINGS_FILL
        if heading:
            fill = METADATA_FILL if values[0].startswith("Metadata") else SETTINGS_FILL
            for column in range(1, 6):
                ws.cell(row=row, column=column).fill = fill
        row += 1
    row += 1
    for line in GUIDE_NOTES:
        ws.cell(row=row, column=1, value=line).font = font()
        row += 1
    for letter, width in zip("ABCDE", (10, 20, 10, 64, 44)):
        ws.column_dimensions[letter].width = width
    return ws


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / "public" / "templates"
    out.mkdir(parents=True, exist_ok=True)

    template = Workbook()
    tracks_sheet(template)
    guide_sheet(template)
    template.save(out / "genome-browser-tracks-template.xlsx")

    example = Workbook()
    ws, headers = tracks_sheet(example, EXAMPLE_METADATA)
    fill_tracks(ws, headers, [{**track, "Assembly": "hg38"} for track in EXAMPLE_TRACKS])
    guide_sheet(example)
    example.save(out / "genome-browser-tracks-example.xlsx")
    print("Wrote", ", ".join(sorted(path.name for path in out.glob("*.xlsx"))), "to", out)


if __name__ == "__main__":
    main()
