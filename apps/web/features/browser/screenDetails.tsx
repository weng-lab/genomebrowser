import type { AnyTrackModule } from "@weng-lab/genomebrowser";
import { ccreBigBedDetails } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneDetails } from "@weng-lab/genomebrowser-tracks/gene";

const screenUrl = "https://screen.wenglab.org";

/** SCREEN's name for each assembly it covers, by the browser's assembly ID. */
const screenAssemblies: Partial<Record<string, string>> = { hg38: "GRCh38", mm10: "mm10" };

/**
 * The track modules with gene and cCRE details whose names link to the gene's or cCRE's SCREEN
 * page, for an assembly SCREEN covers. Every other module, and every other assembly's, is left
 * as it is.
 */
export function withScreenDetails<Modules extends readonly AnyTrackModule[]>(
  modules: Modules,
  assemblyId: string,
): Modules {
  const assembly = screenAssemblies[assemblyId];
  if (!assembly) return modules;
  const page = (kind: "gene" | "ccre", id: string) =>
    id ? `${screenUrl}/${assembly}/${kind}/${encodeURIComponent(id)}` : undefined;
  const details: Partial<Record<string, unknown>> = {
    "ccre-bigbed": ccreBigBedDetails({ featureLink: (item) => page("ccre", item.name) }),
    gene: geneDetails({ featureLink: (item) => page("gene", item.feature.geneName) }),
  };
  return modules.map((module) =>
    details[module.type] ? { ...module, detailsComponent: details[module.type] } : module,
  ) as unknown as Modules;
}
