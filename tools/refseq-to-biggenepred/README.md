# UCSC RefSeq BigGenePred

Generate two indexed BigBed files for the **NCBI RefSeq** track set from UCSC's
[ncbiRefSeq](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/ncbiRefSeq.txt.gz)
and
[ncbiRefSeqCurated](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/ncbiRefSeqCurated.txt.gz)
genePred tables for hg38 or the corresponding [mm10 tables](https://hgdownload.soe.ucsc.edu/goldenPath/mm10/database/).

Use Python 3.10 or newer, `sort`, and the UCSC `genePredToBigGenePred` and `bedToBigBed`
[utilities](https://hgdownload.soe.ucsc.edu/admin/exe/) on `PATH`. From the repository root:

```sh
python3 tools/refseq-to-biggenepred/convert.py apps/web/public/refseq/hg38
python3 tools/refseq-to-biggenepred/convert.py --assembly mm10 apps/web/public/refseq/mm10
```

The default assembly is hg38. The tool downloads the tables, chromosome sizes from UCSC's
`chromInfo` table, and the standard BigGenePred AutoSQL. Pass `--source-dir` to reuse downloads
for the selected assembly. The tool removes the SQL `bin` column, converts to BED12+8,
puts negative-strand exon frames in transcript order,
and uses the gene symbol to group isoforms. It builds both files before replacing either
output. The chromosome list includes UCSC patch and alternate sequences.

In an hg38 or mm10 session, find **NCBI RefSeq** under **Add tracks** › **Library** › **Gene Annotations**. Open it and
use **Add all 2 tracks** to add both tracks as a set, or add either track on its own.
The app reads these hosted BigGenePred files over HTTPS byte ranges.

| Assembly | RefSeq Curated | RefSeq All |
| --- | --- | --- |
| hg38 | [ncbiRefSeqCurated.bb](https://users.wenglab.org/niship/ncbiRefSeqCurated.bb) | [ncbiRefSeq.bb](https://users.wenglab.org/niship/ncbiRefSeq.bb) |
| mm10 | [mm10ncbiRefSeqCurated.bb](https://users.wenglab.org/niship/mm10ncbiRefSeqCurated.bb) | [mm10ncbiRefSeq.bb](https://users.wenglab.org/niship/mm10ncbiRefSeq.bb) |

The local outputs at both example paths are ignored by Git.
