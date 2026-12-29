// Loaded only in the spawned Next process. Keep the real /api/screen-graphql
// route, including its authentication and query validation, in the path.
const fetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === "https://screen.api.wenglab.org/graphql") {
    const { variables } = await new Request(input, init).json();
    const prefix = String(variables.name_prefix).toUpperCase();
    const gene = [
      {
        id: "ENSG00000181449",
        name: "SOX2",
        description: "SRY-box 2",
        coordinates: { chromosome: "chr3", start: 181711925, end: 181714436 },
      },
    ].filter((entry) => entry.name.startsWith(prefix));
    return Response.json({ data: { gene } });
  }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error(`Unexpected external request to ${url.origin}`);
  }
  return fetch(input, init);
};
