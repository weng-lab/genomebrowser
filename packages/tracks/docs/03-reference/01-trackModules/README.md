# Track modules

Choose a track by the source you already have. Each module includes a renderer, settings panel, and configuration schema. Data tracks also provide tooltips.

## Using modules

[Create and validate tracks](trackCreation.md) covers registration, creation input, and schemas shared by all first-party modules. Import individual modules from their track subpaths, or use [firstPartyTrackModules](../02-collectionsAndSchemas/firstPartyTrackModules.md) to register them all.

## BAM files

- [BAM](bam.md) reads coordinate-sorted alignments with a BAI index. It stacks a coverage graph, splice-junction arcs, and strand-colored alignments drawn in dense, squish, pack, or full layouts.

## BigBed files

- [BigBed](bigbed.md) reads one general BigBed file. Use it for genomic intervals and BED-like metadata.
- [ClinGen](clingen.md) groups four hg38 clinical curation BigBeds with source colors and selectable annotation details.
- [ClinVar](clinvar.md) groups hg38 SNVs, CNVs, and interpretations with indexed submission details.
- [dbSNP 155](dbsnp.md) groups the All and Common hg38 variant datasets with consequence-colored glyphs, filters, details, and indexed density summaries.
- [GWAS Catalog](gwas.md) shows hg38 study associations with trait and publication details.
- [UCSC assembly and repeat annotations](ucscAnnotations.md) reads Simple Repeats, Gaps, and Segmental Duplications as typed BigBeds.
- [RepeatMasker](repeatMasker.md): switch between standard annotations and joined models within one track.
- [cCRE BigBed](ccre.md) reads an ENCODE aggregate cCRE BigBed file. Use it when the columns match the cCRE schema and you want cCRE classification in the tooltip.
- [BulkBed](bulkbed.md) reads several BigBed files. Use it to place one named dataset in each row of a single track.
- [Gene](gene.md) reads standard BigGenePred and BigGenePredPlusV1 records. Use it to show every transcript, transcripts matching selected tags, or a merged gene structure.

These files must be available to the browser and support byte-range requests.

## BigWig files

- [BigWig](bigwig.md) reads one BigWig file. Use it for a quantitative signal with full or dense display.
- [MethylC](methylc.md) reads up to eight BigWig files for plus- and minus-strand CpG, CHG, CHH, and depth channels.
- [dynseq](dynseq.md) reads a per-base score BigWig with a reference 2bit. Use it when the identity of the scored base matters, such as conservation or model attribution signals.
- [CAVE](cave.md) reads a package-selected pair of hg38 BigWig files for hmC and OXBS. Use it only for the built-in neurotransmitter and age combinations. It does not accept source URLs.

For URL-backed files, see [Data source troubleshooting](../../04-troubleshooting.md) when a source does not load.

## Coordinates and reference DNA

- [Ruler](ruler.md) draws genomic coordinates and optional 2bit reference bases at close zoom.

Return to [Tracks API reference](../README.md).
