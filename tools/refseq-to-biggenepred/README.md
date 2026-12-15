# UCSC hg38 RefSeq BigGenePred

Generate two indexed BigBed files for the **NCBI RefSeq** track set from UCSC's
[ncbiRefSeq](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/ncbiRefSeq.txt.gz)
and
[ncbiRefSeqCurated](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/ncbiRefSeqCurated.txt.gz)
genePred tables. These are the same sources used by the native
[NCBI RefSeq composite](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=refSeqComposite).

Use Python 3.10 or newer, `sort`, and the UCSC `genePredToBigGenePred` and `bedToBigBed`
[utilities](https://hgdownload.soe.ucsc.edu/admin/exe/) on `PATH`. From the repository root:

```sh
python3 tools/refseq-to-biggenepred/convert.py apps/web/public/refseq/hg38
```

The tool downloads the tables, hg38 chromosome sizes from UCSC's `chromInfo` table, and the
standard BigGenePred AutoSQL. Pass `--source-dir` to reuse existing downloads. It removes the SQL
`bin` column, converts to BED12+8, puts negative-strand exon frames in transcript order,
and uses the gene symbol to group isoforms. It builds both files before replacing either
output. The chromosome list includes UCSC patch and alternate sequences.

In an hg38 session, find **NCBI RefSeq** under **Tracks** › **Library** › **UCSC**. Use the
collection's add button to add both tracks as a set, or expand it to add either track on its own.
The app reads the
[hosted Curated](https://users.wenglab.org/niship/ncbiRefSeqCurated.bb) and
[hosted All](https://users.wenglab.org/niship/ncbiRefSeq.bb) files over HTTPS byte ranges.
The local outputs at the example path are ignored by Git.
