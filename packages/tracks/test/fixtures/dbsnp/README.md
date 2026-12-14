# dbSNP 155 BigBed fixtures

These files contain selected public UCSC hg38 records from the All and Common dbSNP 155 BigBeds at APOE, HBB, and CFTR. They include APOE rs429358 and rs7412, HBB insertion rs1554917535, and records with multiple alternate alleles. The two fixtures are independent source subsets.

Rebuild them with UCSC's hg38 chromosome sizes, `bigDbSnp.as`, and `bedToBigBed -tab -type=bed4+13 -as=bigDbSnp.as input.bed hg38.chrom.sizes output.bb`. [UCSC source schema](https://github.com/ucscGenomeBrowser/kent/blob/master/src/hg/lib/bigDbSnp.as)
