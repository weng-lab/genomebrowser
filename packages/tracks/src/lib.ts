import { repeatMaskerModule } from "./repeatmasker";
import { bamModule } from "./bam";
import { dynseqModule } from "./dynseq";
import { rulerModule } from "./ruler";
import { bigBedModule } from "./bigbed";
import { bigWigModule } from "./bigwig";
import { bigWigSignalModule } from "./bigwig-signal";
import { bulkBedModule } from "./bulkbed";
import { caveModule } from "./cave";
import { ccreBigBedModule } from "./ccre";
import { clinGenModule } from "./clingen";
import { dbSnpModule } from "./dbsnp";
import { clinVarModule } from "./clinvar";
import { dgvModule } from "./dgv";
import { geneModule } from "./gene";
import { gnomadModule } from "./gnomad";
import { gwasModule } from "./gwas";
import { hgncModule } from "./hgnc";
import { methylCModule } from "./methylc";
import { problematicRegionsModule } from "./problematic-regions";
import { ucscAnnotationModule } from "./ucsc-annotations";

export const firstPartyTrackModules = [
  rulerModule,
  dynseqModule,
  bigBedModule,
  bigWigModule,
  bulkBedModule,
  caveModule,
  ccreBigBedModule,
  geneModule,
  methylCModule,
  bamModule,
  repeatMaskerModule,
  clinGenModule,
  clinVarModule,
  dbSnpModule,
  gwasModule,
  dgvModule,
  ucscAnnotationModule,
  hgncModule,
  problematicRegionsModule,
  gnomadModule,
  bigWigSignalModule,
] as const;
