# Track modules

Choose a track by the source you already have. Each module includes a renderer, settings panel, and configuration schema. Data tracks also provide tooltips.

## Using modules

[Create and validate tracks](trackCreation.md) covers registration, creation input, and schemas shared by all first-party modules. Import individual modules from their track subpaths, or use [firstPartyTrackModules](../02-collectionsAndSchemas/firstPartyTrackModules.md) to register them all.

## Feature details

BAM, BigBed, BulkBed, cCRE BigBed, ClinGen, ClinVar, dbSNP, Gene, GWAS Catalog, HGNC, Problematic Regions, RepeatMasker, and UCSC assembly and repeat annotation tracks show a selected feature's details when the host passes `GenomeBrowser`'s [`featureDetails`](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/01-browserSetup/GenomeBrowser.md#feature-details). Click a feature and its details render in the track's container: the fields its tooltip shows, untruncated, or for ClinGen, ClinVar, dbSNP, and GWAS Catalog, the full details with links. A gene part with more than three supporting transcripts lists the first three and a button that shows the rest. UCSC assembly and repeat annotations show dataset-specific fields, including gap codes and alignment statistics. BigBed, BulkBed, cCRE BigBed, ClinGen, ClinVar, dbSNP, GWAS Catalog, HGNC, Problematic Regions, and UCSC assembly and repeat annotation features also take keyboard focus, so pressing Enter or Space on one shows its details too. BAM, Gene, and RepeatMasker features respond to the pointer only. Without a host, ClinGen, ClinVar, dbSNP, GWAS Catalog, HGNC, Problematic Regions, and UCSC assembly and repeat annotations open the details in their own dialog and the other tracks show tooltips only. A track's `interaction.onClick` replaces the details. Signal tracks (BigWig, MethylC, dynseq, and CAVE) show tooltips only.

## BAM files

- [BAM](bam.md) reads coordinate-sorted alignments with a BAI index. It stacks a coverage graph, splice-junction arcs, and strand-colored alignments drawn in dense, squish, pack, or full layouts.

## BigBed files

- [BigBed](bigbed.md) reads one general BigBed file. Use it for genomic intervals and BED-like metadata.
- [ClinGen](clingen.md) groups four hg38 clinical curation BigBeds with source colors and selectable annotation details.
- [ClinVar](clinvar.md) groups hg38 SNVs, CNVs, and interpretations with indexed submission details.
- [dbSNP 155](dbsnp.md) groups the All and Common hg38 variant datasets with consequence-colored glyphs, filters, details, and indexed density summaries.
- [DGV Structural Variation](dgv.md) shows merged, supporting, and Gold Standard hg38 variants.
- [HGNC](hgnc.md) shows human gene nomenclature, locus types, and external identifiers.
- [Problematic Regions](problematicRegions.md) shows hg38 ENCODE Blacklist V2 and GRC Exclusions.
- [gnomAD](gnomad.md) shows hg38 exome and genome variants, rare CNVs, and transcript constraint.
- [GWAS Catalog](gwas.md) shows hg38 study associations with trait and publication details.
- [UCSC interval annotations](ucscAnnotations.md) reads Simple Repeats, Gaps, Segmental Duplications, and phastCons Conserved Elements as typed BigBeds.
- [RepeatMasker](repeatMasker.md): switch between standard annotations and joined models within one track.
- [cCRE BigBed](ccre.md) reads an ENCODE aggregate cCRE BigBed file. Use it when the columns match the cCRE schema and you want cCRE classification in the tooltip.
- [BulkBed](bulkbed.md) reads several BigBed files. Use it to place one named dataset in each row of a single track.
- [Gene](gene.md) reads standard BigGenePred and BigGenePredPlusV1 records. Use it to show every transcript, transcripts matching selected tags, or a merged gene structure.

These files must be available to the browser and support byte-range requests.

## BigWig files

- [BigWig](bigwig.md) displays quantitative signals, including signed conservation scores and overlaid BigWig sources, in Full or Dense.
- [MethylC](methylc.md) reads up to eight BigWig files for plus- and minus-strand CpG, CHG, CHH, and depth channels.
- [dynseq](dynseq.md) reads a per-base score BigWig with a reference 2bit. Use it when the identity of the scored base matters, such as conservation or model attribution signals.
- [CAVE](cave.md) reads a package-selected pair of hg38 BigWig files for hmC and OXBS. Use it only for the built-in neurotransmitter and age combinations. It does not accept source URLs.

For URL-backed files, see [Data source troubleshooting](../../04-troubleshooting.md) when a source does not load.

## Coordinates and reference DNA

- [Ruler](ruler.md) draws genomic coordinates and optional 2bit reference bases at close zoom.

Return to [Tracks API reference](../README.md).
