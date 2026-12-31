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

Use `--tables` to reuse a directory containing the selected UCSC table dumps and `--chrom-sizes` to use a local chromosome size file that includes the patch scaffolds. Host the BigBeds at HTTPS URLs that support byte ranges and browser CORS. For hg38, find Simple Repeats and Segmental Duplications in **Library → Repeats and Genome Quality → Repeat Annotations** and Gaps in **Assembly Gaps**.

To build the conserved elements BigBed from the official BED5 table, run:

```sh
python3 tools/ucsc-annotations-to-bigbed/convert.py /tmp/phastcons-elements --table phastConsElements100way
```

The converted track retains the `lod=…` name and the separate 0–1000 BED score from the [UCSC SQL schema](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/phastConsElements100way.sql). Check the layout and annotation count with `bigBedInfo -as`. The [hosted BigBed](https://users.wenglab.org/niship/phastConsElements100way.hg38.bb) supplies the hg38 **Library → Evolutionary Conservation → Conservation** set.

The [track module](../../packages/tracks/docs/03-reference/01-trackModules/ucscAnnotations.md) can read repeat, gap, and segmental duplication BigBeds for other assemblies if the layouts and chromosome names match. The tables handled by `convert.py` are for hg38. The Library also offers RepeatMasker for hg38 and mm10 through a separate track module.

## mm10 RepeatMasker

The mouse track uses [rmskOutCurrent](https://hgdownload.soe.ucsc.edu/goldenPath/mm10/database/rmskOutCurrent.txt.gz) for Standard annotations and [rmskJoinedCurrent](https://hgdownload.soe.ucsc.edu/goldenPath/mm10/database/rmskJoinedCurrent.txt.gz) for Joined repeats. The latter needs additional fields from the former. Use the two **Current** dumps together.

With Python 3.10 or later, GNU `sort`, and UCSC's `bedToBigBed` and `bigBedInfo` on `PATH`, run from the repository root. The preparation step writes both BEDs in a temporary directory and needs several GB of free space.

```sh
set -e
work=$(mktemp -d)
base=https://hgdownload.soe.ucsc.edu/goldenPath/mm10
for table in rmskOutCurrent rmskJoinedCurrent; do
  curl -fLsS "$base/database/$table.txt.gz" -o "$work/$table.txt.gz"
done
curl -fLsS "$base/bigZips/mm10.chrom.sizes" -o "$work/mm10.chrom.sizes"
curl -fLsS https://genome.ucsc.edu/goldenPath/help/examples/bigRmskBed.as -o "$work/bigRmskBed.as"

python3 tools/ucsc-annotations-to-bigbed/prepare_mm10_repeatmasker.py "$work"
LC_ALL=C sort -s -k1,1 -k2,2n "$work/joined.bed" -o "$work/joined.sorted.bed"
bedToBigBed -tab -type=bed6+11 -as=packages/reader/test/fixtures/bigbed/repeatmasker.as \
  "$work/standard.bed" "$work/mm10.chrom.sizes" "$work/mm10_ucsc_std_rmsk.bb"
bedToBigBed -tab -type=bed9+5 -as="$work/bigRmskBed.as" \
  "$work/joined.sorted.bed" "$work/mm10.chrom.sizes" "$work/mm10_rmsk.bb"
bigBedInfo -as "$work/mm10_ucsc_std_rmsk.bb"
bigBedInfo -as "$work/mm10_rmsk.bb"
```

[The preparation script](prepare_mm10_repeatmasker.py) drops the SQL bin and caps the standard BED score at 1,000 while retaining the full Smith–Waterman score. It joins fragments by chromosome and repeat ID, adds the descriptions, and converts the joined divergence score to tenths of a percent. It retains signed block lengths, reconstructs missing alignments, and corrects the one-base offset of the chr8 ID_B1 repeat. The stable sort restores chromosome and start order after those coordinate repairs.

The [standard AutoSQL](../../packages/reader/test/fixtures/bigbed/repeatmasker.as) defines 17 fields. The [joined AutoSQL](https://genome.ucsc.edu/goldenPath/help/examples/bigRmskBed.as) defines 14. Check the counts against the hosted files before publishing replacements on an HTTPS server with CORS and byte ranges.

| View | Hosted file | Records |
| --- | --- | --- |
| Standard annotations | [mm10_ucsc_std_rmsk.bb](https://users.wenglab.org/niship/mm10_ucsc_std_rmsk.bb) | 5,235,046 |
| Joined repeats | [mm10_rmsk.bb](https://users.wenglab.org/niship/mm10_rmsk.bb) | 4,646,879 |
