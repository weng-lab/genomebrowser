import type { AssemblyDefinition } from "@weng-lab/genomebrowser";
import type { ControlToolbarProps } from "@weng-lab/genomebrowser-ui";

/** The app's route that relays gene, SNP, and cCRE searches to the lab's gateway with its key. */
export const screenSearchUrl = "/api/screen-graphql";

/** The assemblies SCREEN covers, by the browser's assembly ID, with the name SCREEN knows each by. */
const screenAssemblies: Partial<Record<string, "GRCh38" | "mm10">> = {
  hg38: "GRCh38",
  mm10: "mm10",
};

/** SCREEN's name for the assembly with this ID, or undefined when SCREEN doesn't cover it. */
export const screenAssembly = (assemblyId: string) => screenAssemblies[assemblyId];

/** The lab search's name for `assembly`, or undefined when it has nothing for it. */
export const screenSearchAssembly = (assembly: AssemblyDefinition) => screenAssembly(assembly.id);

/** Whether `name` is a cCRE's whole SCREEN accession, such as `EH38E3018683`. */
export const isCcreAccession = (name: string) => /^E[HM]\d{2}E\d{1,10}$/.test(name);

/**
 * The toolbar's region search for `assembly`: coordinates, genes, and cCREs where the lab's
 * search covers the assembly, SNPs too on hg38, which is the only assembly its SNPs cover, and
 * coordinates alone where it covers nothing.
 */
export function toolbarSearch(assembly: AssemblyDefinition): ControlToolbarProps["search"] {
  const searchAssembly = screenSearchAssembly(assembly);
  if (!searchAssembly)
    return { assembly: "GRCh38", graphqlUrl: screenSearchUrl, queries: ["Coordinate"] };
  return {
    assembly: searchAssembly,
    graphqlUrl: screenSearchUrl,
    queries:
      searchAssembly === "GRCh38"
        ? ["Gene", "SNP", "cCRE", "Coordinate"]
        : ["Gene", "cCRE", "Coordinate"],
  };
}
