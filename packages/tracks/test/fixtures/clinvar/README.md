# ClinVar hg38 fixtures

These subsets came from the four official hg38 ClinVar BigBeds on December 8,
2026, using `bigBedToBed -chrom=chr17 -start=43000000 -end=43100000`. The BED
rows preserve the selected source records. The tests synthesize point
insertions and crowded regions from decoded rows and use the original SCV
and variant IDs for cross-reference tests.

```sh
bedToBigBed -tab -type=bed12+38 -as=clinvarMain.as clinvarMain.bed chrom.sizes clinvarMain.bb
bedToBigBed -tab -type=bed12+38 -as=clinvarCnv.as clinvarCnv.bed chrom.sizes clinvarCnv.bb
bedToBigBed -tab -type=bed9+5 -as=clinvarSubLolly.as clinvarSubLolly.bed chrom.sizes clinvarSubLolly.bb
bedToBigBed -tab -type=bed9+17 -as=clinvarSub.as clinvarSub.bed chrom.sizes clinvarSub.bb
```
