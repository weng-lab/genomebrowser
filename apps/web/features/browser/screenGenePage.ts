import { useEffect, useState } from "react";
import { fetchScreen } from "./screenQuery";
import { ensemblGeneId, screenPage, type ScreenAssembly } from "./screenSearch";

/**
 * The relay's gene lookup, by operation name; the relay sends its own copy of the query, which
 * asks for more than the ID and name read here.
 */
const genesQuery = `
  query Genes($idprefix: [String!], $name_prefix: [String!], $assembly: String!, $version: Int, $limit: Int) {
    gene(idprefix: $idprefix, name_prefix: $name_prefix, assembly: $assembly, version: $version, limit: $limit) {
      id
      name
    }
  }
`;

type GenesReply = { gene: { id: string; name: string }[] };

/**
 * The GENCODE versions SCREEN's gene pages search, in the order they search them. A gene page
 * only finds a gene by its exact name in one of these.
 */
const gencodeVersions: Record<ScreenAssembly, number[]> = {
  GRCh38: [40, 29],
  mm10: [25],
};

/** A gene as the browser's gene tracks name it. */
type Gene = { geneId: string; geneName: string };

/**
 * The name SCREEN's gene page knows `gene` by, or undefined when SCREEN doesn't have it or can't be
 * asked. Gene tracks can be newer than SCREEN's GENCODE, which names some genes differently or
 * lacks them, so the gene is looked up by its Ensembl ID first, then by its exact name, such as
 * for a gene whose ID changed or a track without Ensembl IDs.
 */
export async function screenGeneName(
  assembly: ScreenAssembly,
  gene: Gene,
  signal: AbortSignal,
): Promise<string | undefined> {
  const id = ensemblGeneId(gene.geneId);
  const versions = gencodeVersions[assembly];
  const lookups = [
    ...(id ? versions.map((version) => ({ by: "id" as const, version })) : []),
    ...(gene.geneName ? versions.map((version) => ({ by: "name" as const, version })) : []),
  ];
  for (const { by, version } of lookups) {
    const reply = await fetchScreen<GenesReply>(
      genesQuery,
      {
        assembly: assembly.toLowerCase(),
        version,
        limit: 10,
        ...(by === "id" ? { idprefix: [id] } : { name_prefix: [gene.geneName] }),
      },
      signal,
    );
    // Signed out, without SCREEN's key, or failing, SCREEN can't say which page is the gene's.
    if (reply.status !== "loaded") return undefined;
    const match = reply.data.gene.find((found) =>
      by === "id" ? ensemblGeneId(found.id) === id : found.name === gene.geneName,
    );
    if (match?.name) return match.name;
  }
  return undefined;
}

/**
 * `gene`'s SCREEN page, once SCREEN is found to have it; undefined while it's looked up, and when
 * SCREEN doesn't have it or can't be asked. An earlier gene's page is never returned for a later one.
 */
export function useScreenGenePage(assembly: ScreenAssembly, gene: Gene): string | undefined {
  const { geneId, geneName } = gene;
  const key = JSON.stringify([assembly, geneId, geneName]);
  const [found, setFound] = useState<{
    key: string;
    name: string | undefined;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    const settle = (name: string | undefined) => {
      if (!controller.signal.aborted) setFound({ key, name });
    };
    // A reply that isn't what the lookup expects leaves the gene without a button.
    screenGeneName(assembly, { geneId, geneName }, controller.signal).then(settle, () =>
      settle(undefined),
    );
    return () => controller.abort();
  }, [assembly, geneId, geneName, key]);
  const name = found?.key === key ? found.name : undefined;
  return name && screenPage(assembly, "gene", name);
}
