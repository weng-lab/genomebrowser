// Loaded only in the spawned Next process. Keep the real /api/screen-graphql
// route, including its authentication and query validation, in the path.
const fetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === "https://screen.api.wenglab.org/graphql") {
    const { query, variables } = await new Request(input, init).json();
    // The relay sends its own query text. Only the gene lookup has offline data.
    const operation = /^\s*query\s+(\w+)/.exec(query)?.[1];
    switch (operation) {
      case "suggestions":
        return Response.json({ data: { snpAutocompleteQuery: [] } });
      case "cCREAutocompleteQuery":
        return Response.json({ data: { cCREAutocompleteQuery: [] } });
      case "CcreZScores":
        return Response.json({ data: { getcCREZScoresQuery: [] } });
      case "GeneExpression":
        return Response.json({ data: { gene_dataset: [] } });
      case "Genes":
        break;
      default:
        throw new Error(`No offline data for ${operation}`);
    }
    const prefix = String(variables.idprefix ?? variables.name_prefix).toUpperCase();
    const gene = [
      {
        id: "ENSG00000181449",
        name: "SOX2",
        description: "SRY-box 2",
        coordinates: { chromosome: "chr3", start: 181711925, end: 181714436 },
      },
    ].filter((entry) => (variables.idprefix ? entry.id : entry.name).startsWith(prefix));
    return Response.json({ data: { gene } });
  }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error(`Unexpected external request to ${url.origin}`);
  }
  return fetch(input, init);
};
