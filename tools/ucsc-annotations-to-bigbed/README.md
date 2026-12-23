# UCSC hg38 annotation BigBeds

This converter produces indexed BigBeds from the UCSC hg38 database dumps. It builds the three assembly and repeat tracks by default.

| Track | UCSC table | Output | Layout |
| --- | --- | --- | --- |
| Simple Repeats | [simpleRepeat](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/simpleRepeat.txt.gz) | `simpleRepeat.hg38.bb` | BED4+12 |
| Gaps | [gap](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/gap.txt.gz) | `gap.hg38.bb` | BED3+5 |
| Segmental Duplications | [genomicSuperDups](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/genomicSuperDups.txt.gz) | `genomicSuperDups.hg38.bb` | BED6+23 |
| 100-way phastCons Conserved Elements | [phastConsElements100way](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/phastConsElements100way.txt.gz) | `phastConsElements100way.hg38.bb` | BED5 |

It removes the SQL bin column and preserves the coordinates and annotation fields. Chromosome sizes come from UCSC's hg38 `chromInfo` table, including patch scaffolds used by the annotation dumps.

With Python 3.10 or later, `sort`, and UCSC's [bedToBigBed](https://hgdownload.soe.ucsc.edu/admin/exe/) on `PATH`, run from the repository root:

```sh
python3 tools/ucsc-annotations-to-bigbed/convert.py /tmp/ucsc-annotations-hg38
```

Use `--tables` to reuse a directory containing the selected UCSC table dumps and `--chrom-sizes` to use a local chromosome size file that includes the patch scaffolds. Host the BigBeds at HTTPS URLs that support byte ranges and browser CORS. The web app lists the three fixed sources under **Library → UCSC → Repeat annotations**.

To build the conserved elements BigBed from the official BED5 table, run:

```sh
python3 tools/ucsc-annotations-to-bigbed/convert.py /tmp/phastcons-elements --table phastConsElements100way
```

The converted track retains the `lod=…` name and the separate 0–1000 BED score from the [UCSC SQL schema](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/phastConsElements100way.sql). Check the layout and annotation count with `bigBedInfo -as`. The [hosted BigBed](https://users.wenglab.org/niship/phastConsElements100way.hg38.bb) supplies the hg38 **Library → Evolutionary Conservation → Conservation** set.

The [track module](../../packages/tracks/docs/03-reference/01-trackModules/ucscAnnotations.md) can read repeat, gap, and segmental duplication BigBeds for other assemblies if the layouts and chromosome names match. The converter and web Library entries currently target hg38.
