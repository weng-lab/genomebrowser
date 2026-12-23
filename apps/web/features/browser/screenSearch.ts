import type { AssemblyDefinition } from "@weng-lab/genomebrowser";
import type { ControlToolbarProps } from "@weng-lab/genomebrowser-ui";

/** The app's route that relays gene, SNP, and cCRE searches to the lab's gateway with its key. */
export const screenSearchUrl = "/api/screen-graphql";

/** An assembly SCREEN covers, by the name SCREEN knows it by. */
export type ScreenAssembly = "GRCh38" | "mm10";

/** The assemblies SCREEN covers, by the browser's assembly ID, with the name SCREEN knows each by. */
const screenAssemblies: Partial<Record<string, ScreenAssembly>> = {
  hg38: "GRCh38",
  mm10: "mm10",
};

/** SCREEN's name for the assembly with this ID, or undefined when SCREEN doesn't cover it. */
export const screenAssembly = (assemblyId: string) => screenAssemblies[assemblyId];

/** SCREEN's page about the gene or cCRE named `name` in `assembly`. */
export const screenPage = (assembly: ScreenAssembly, kind: "gene" | "ccre", name: string) =>
  `https://screen.wenglab.org/${assembly}/${kind}/${encodeURIComponent(name)}`;

/** The lab search's name for `assembly`, or undefined when it has nothing for it. */
export const screenSearchAssembly = (assembly: AssemblyDefinition) => screenAssembly(assembly.id);

/** Whether `name` is a cCRE's whole SCREEN accession, such as `EH38E3018683`. */
export const isCcreAccession = (name: string) => /^E[HM]\d{2}E\d{1,10}$/.test(name);

/** An Ensembl gene ID without its version, as the gateway looks genes up, or undefined. */
export function ensemblGeneId(geneId: string): string | undefined {
  const [id] = geneId.split(".");
  return /^ENS(MUS)?G\d{11}$/.test(id) ? id : undefined;
}

/**
 * The toolbar's region search for `assembly`: coordinates, genes, and cCREs where the lab's
 * search covers the assembly, SNPs too on hg38, which is the only assembly its SNPs cover, and
 * coordinates alone where it covers nothing.
 */
export function toolbarSearch(assembly: AssemblyDefinition): ControlToolbarProps["search"] {
  const searchAssembly = screenSearchAssembly(assembly);
  if (!searchAssembly)
    return {
      assembly: "GRCh38",
      graphqlUrl: screenSearchUrl,
      queries: ["Coordinate"],
    };
  return {
    assembly: searchAssembly,
    graphqlUrl: screenSearchUrl,
    queries:
      searchAssembly === "GRCh38"
        ? ["Gene", "SNP", "cCRE", "Coordinate"]
        : ["Gene", "cCRE", "Coordinate"],
  };
}
