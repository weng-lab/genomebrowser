import type { AssemblyDefinition } from "@weng-lab/genomebrowser";
import type { ControlToolbarProps } from "@weng-lab/genomebrowser-ui";

/** The app's route that relays gene, SNP, and cCRE searches to the lab's gateway with its key. */
export const screenSearchUrl = "/api/screen-graphql";

/** The assemblies the lab's search covers, by the name it knows each one by. */
const searchAssemblies: Partial<Record<string, "GRCh38" | "mm10">> = {
  hg38: "GRCh38",
  mm10: "mm10",
};

/** The lab search's name for `assembly`, or undefined when it has nothing for it. */
export const screenSearchAssembly = (assembly: AssemblyDefinition) => searchAssemblies[assembly.id];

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
