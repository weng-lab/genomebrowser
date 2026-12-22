import type { AnyTrackModule } from "@weng-lab/genomebrowser";
import { ccreBigBedDetails } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneDetails } from "@weng-lab/genomebrowser-tracks/gene";
import { isCcreAccession, screenAssembly } from "./screenSearch";

const screenUrl = "https://screen.wenglab.org";

/**
 * The track modules with gene and cCRE details whose names link to the gene's or cCRE's SCREEN
 * page, for an assembly SCREEN covers. A cCRE's name links only when it is a SCREEN accession,
 * since a custom cCRE track's names may not be. Every other module, and every other assembly's,
 * is left as it is.
 */
export function withScreenDetails<Modules extends readonly AnyTrackModule[]>(
  modules: Modules,
  assemblyId: string,
): Modules {
  const assembly = screenAssembly(assemblyId);
  if (!assembly) return modules;
  const page = (kind: "gene" | "ccre", id: string) =>
    id ? `${screenUrl}/${assembly}/${kind}/${encodeURIComponent(id)}` : undefined;
  const details: Partial<Record<string, unknown>> = {
    "ccre-bigbed": ccreBigBedDetails({
      featureLink: (item) => (isCcreAccession(item.name) ? page("ccre", item.name) : undefined),
    }),
    gene: geneDetails({ featureLink: (item) => page("gene", item.feature.geneName) }),
  };
  return modules.map((module) =>
    details[module.type] ? { ...module, detailsComponent: details[module.type] } : module,
  ) as unknown as Modules;
}
