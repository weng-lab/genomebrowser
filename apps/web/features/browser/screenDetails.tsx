import Box from "@mui/material/Box";
import type { AnyTrackModule } from "@weng-lab/genomebrowser";
import { ccreBigBedDetails } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneDetails } from "@weng-lab/genomebrowser-tracks/gene";
import { useScreenGenePage } from "./screenGenePage";
import { isCcreAccession, screenAssembly, screenPage } from "./screenSearch";

/**
 * The track modules with gene and cCRE details that have a button, with SCREEN's logo across from
 * the gene's or cCRE's name, opening its SCREEN page, for an assembly SCREEN covers. A cCRE has the
 * button only when its name is a SCREEN accession, since a custom cCRE track's names may not be.
 * A gene has it once SCREEN is found to have the gene, which takes a lookup, since SCREEN's
 * GENCODE may name it differently or lack it. Every other module, and every other assembly's, is
 * left as it is.
 */
export function withScreenDetails<Modules extends readonly AnyTrackModule[]>(
  modules: Modules,
  assemblyId: string,
): Modules {
  const assembly = screenAssembly(assemblyId);
  if (!assembly) return modules;
  const screenButton = {
    label: "Open in SCREEN",
    icon: (
      <Box component="img" src="/screen-logo.svg" alt="" sx={{ display: "block", height: 32 }} />
    ),
  };
  const details: Partial<Record<string, unknown>> = {
    "ccre-bigbed": ccreBigBedDetails({
      featureLink: {
        ...screenButton,
        useHref: (item) =>
          isCcreAccession(item.name) ? screenPage(assembly, "ccre", item.name) : undefined,
      },
    }),
    gene: geneDetails({
      featureLink: {
        ...screenButton,
        useHref: (item) => useScreenGenePage(assembly, item.feature),
      },
    }),
  };
  return modules.map((module) =>
    details[module.type] ? { ...module, detailsComponent: details[module.type] } : module,
  ) as unknown as Modules;
}
