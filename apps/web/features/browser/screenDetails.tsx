import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { AnyTrackModule } from "@weng-lab/genomebrowser";
import { ccreBigBedDetails } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneDetails } from "@weng-lab/genomebrowser-tracks/gene";
import type { ComponentProps } from "react";
import { CcreScreenClassification } from "./components/CcreScreenClassification";
import { GeneExpressionViolin } from "./components/GeneExpressionViolin";
import { SectionErrorBoundary } from "./components/SectionErrorBoundary";
import { ensemblGeneId } from "./geneExpression";
import { isCcreAccession, screenAssembly } from "./screenSearch";

const screenUrl = "https://screen.wenglab.org";

/**
 * The track modules with gene and cCRE details that have a button, with SCREEN's logo across from
 * the gene's or cCRE's name, opening its SCREEN page, for an assembly SCREEN covers. A cCRE has the
 * button only when its name is a SCREEN accession, since a custom cCRE track's names may not be;
 * such a cCRE's details also show how SCREEN classifies it, across all biosamples and in each,
 * and an Ensembl gene's show its expression in each tissue. Every other module, and every other
 * assembly's, is left as it is.
 */
export function withScreenDetails<Modules extends readonly AnyTrackModule[]>(
  modules: Modules,
  assemblyId: string,
): Modules {
  const assembly = screenAssembly(assemblyId);
  if (!assembly) return modules;
  const page = (kind: "gene" | "ccre", id: string) =>
    id ? `${screenUrl}/${assembly}/${kind}/${encodeURIComponent(id)}` : undefined;
  const screenButton = {
    label: "Open in SCREEN",
    icon: (
      <Box component="img" src="/screen-logo.svg" alt="" sx={{ display: "block", height: 32 }} />
    ),
  };
  const LinkedCcreDetails = ccreBigBedDetails({
    featureLink: {
      ...screenButton,
      href: (item) => (isCcreAccession(item.name) ? page("ccre", item.name) : undefined),
    },
  });
  function CcreDetails(props: ComponentProps<typeof LinkedCcreDetails>) {
    return (
      <Stack spacing={3}>
        <LinkedCcreDetails {...props} />
        {isCcreAccession(props.item.name) && (
          <SectionErrorBoundary
            key={props.item.name}
            message="SCREEN's classifications could not be loaded."
          >
            <CcreScreenClassification assembly={assembly!} accession={props.item.name} />
          </SectionErrorBoundary>
        )}
      </Stack>
    );
  }
  const LinkedGeneDetails = geneDetails({
    featureLink: { ...screenButton, href: (item) => page("gene", item.feature.geneName) },
  });
  function GeneDetails(props: ComponentProps<typeof LinkedGeneDetails>) {
    const ensemblId = ensemblGeneId(props.item.feature.geneId);
    return (
      <Stack spacing={3}>
        <LinkedGeneDetails {...props} />
        {ensemblId && (
          <SectionErrorBoundary
            key={ensemblId}
            message="SCREEN's expression data could not be loaded."
          >
            <GeneExpressionViolin assembly={assembly!} geneId={ensemblId} />
          </SectionErrorBoundary>
        )}
      </Stack>
    );
  }
  const details: Partial<Record<string, unknown>> = {
    "ccre-bigbed": CcreDetails,
    gene: GeneDetails,
  };
  return modules.map((module) =>
    details[module.type] ? { ...module, detailsComponent: details[module.type] } : module,
  ) as unknown as Modules;
}
