# UCSC hg38 GWAS Catalog BigBed

This tool converts the UCSC [gwasCatalog table dump](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/gwasCatalog.txt.gz) to indexed BigBed for the [GWAS Catalog track](../../packages/tracks/docs/03-reference/01-trackModules/gwas.md). It removes the SQL bin column, keeps every association and its coordinates, and writes BED4+18 with the named fields in [gwasCatalog.as](./gwasCatalog.as).

Use Python 3.10 or later, `sort`, and UCSC's [bedToBigBed](https://hgdownload.soe.ucsc.edu/admin/exe/) on `PATH`. From the repository root, run:

```sh
python3 tools/gwas-catalog-to-bigbed/convert.py /tmp/gwasCatalog.hg38.bb
```

Use `--input` and `--chrom-sizes` to reuse local copies of the UCSC downloads. Generate the file again to refresh it from UCSC.

Host the output at an HTTPS URL with byte-range support and CORS for the browser's origin. Use that URL in the web app's `gwas-catalog.json` Library entry. In an hg38 session, add the track from **Tracks** › **Library** › **UCSC** › **GWAS Catalog**. Attribute the NHGRI-EBI GWAS Catalog and UCSC as the data and mapping sources. [UCSC track description](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=gwasCatalog) · [GWAS Catalog terms and citation guidance](https://www.ebi.ac.uk/gwas/docs/faq/)
