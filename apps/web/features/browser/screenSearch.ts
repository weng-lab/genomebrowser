import type { AssemblyDefinition } from "@weng-lab/genomebrowser";

/** The app's route that relays gene, SNP, and cCRE searches to the lab's gateway with its key. */
export const screenSearchUrl = "/api/screen-graphql";

/** The assemblies the lab's search covers, by the name it knows each one by. */
const searchAssemblies: Partial<Record<string, "GRCh38" | "mm10">> = {
  hg38: "GRCh38",
  mm10: "mm10",
};

/** The lab search's name for `assembly`, or undefined when it has nothing for it. */
export const screenSearchAssembly = (assembly: AssemblyDefinition) => searchAssemblies[assembly.id];
