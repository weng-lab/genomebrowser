# UCSC hg38 assembly and repeat annotation BigBeds

This converter produces three indexed BigBeds from the UCSC hg38 database dumps.

| Track | UCSC table | Output | Layout |
| --- | --- | --- | --- |
| Simple Repeats | [simpleRepeat](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/simpleRepeat.txt.gz) | `simpleRepeat.hg38.bb` | BED4+12 |
| Gaps | [gap](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/gap.txt.gz) | `gap.hg38.bb` | BED3+5 |
| Segmental Duplications | [genomicSuperDups](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/genomicSuperDups.txt.gz) | `genomicSuperDups.hg38.bb` | BED6+23 |

It removes the SQL bin column and preserves the coordinates and annotation fields. Chromosome sizes come from UCSC's hg38 `chromInfo` table, including patch scaffolds used by the annotation dumps.

With Python 3.10 or later, `sort`, and UCSC's [bedToBigBed](https://hgdownload.soe.ucsc.edu/admin/exe/) on `PATH`, run from the repository root:

```sh
python3 tools/ucsc-annotations-to-bigbed/convert.py /tmp/ucsc-annotations-hg38
```

Use `--tables` to reuse a directory containing all three UCSC table dumps and `--chrom-sizes` to use a local chromosome size file that includes the patch scaffolds. Host the BigBeds at HTTPS URLs that support byte ranges and browser CORS. The web app lists the three fixed sources under **Library → UCSC → Repeat annotations**.

The [track module](../../packages/tracks/docs/03-reference/01-trackModules/ucscAnnotations.md) can read another assembly's BigBeds if the layouts and chromosome names match that assembly. The converter and web Library entries currently target hg38.
