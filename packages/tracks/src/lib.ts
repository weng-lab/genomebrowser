import { repeatMaskerModule } from "./repeatmasker";
import { bamModule } from "./bam";
import { dynseqModule } from "./dynseq";
import { rulerModule } from "./ruler";
import { bigBedModule } from "./bigbed";
import { bigWigModule } from "./bigwig";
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
import { methylCModule } from "./methylc";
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
  gnomadModule,
] as const;
