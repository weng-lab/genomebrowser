import "server-only";

/** The lab's GraphQL gateway, which the browser's gene search reads. */
export const screenGraphqlEndpoint = "https://screen.api.wenglab.org/graphql";

/** Searches are small queries; anything larger is refused. */
const maxQueryBytes = 16 * 1024;

/** How long the gateway has to answer a search before the relay gives up on it. */
const gatewayTimeoutMs = 10_000;

/**
 * The gene search `@weng-lab/ui-components` sends. The relay sends this text, never the page's,
 * so the key can only look up genes.
 */
const geneQuery = `
  query Genes(
    $name_prefix: [String!]
    $idprefix: [String!]
    $limit: Int
    $assembly: String!
    $version: Int
    $includealiassearch: Boolean
  ) {
    gene(
      name_prefix: $name_prefix
      idprefix: $idprefix
      limit: $limit
      assembly: $assembly
      orderby: "name"
      version: $version
      includealiassearch: $includealiassearch
    ) {
      id
      name
      description
      coordinates {
        chromosome
        start
        end
      }
      alias
    }
  }
`;

const assemblies = new Set(["grch38", "mm10"]);
const maxPrefixLength = 100;
const maxLimit = 50;

type Prefix = string | [string];

type GeneVariables = {
  assembly: string;
  name_prefix?: Prefix;
  idprefix?: Prefix;
  version?: number;
  limit?: number;
  includealiassearch?: boolean;
};

type ScreenGraphqlOptions = {
  /** Returns whether the caller is signed in. Only signed-in users may relay gene searches. */
  isSignedIn: () => Promise<boolean>;
  /** The gateway's key, kept on the server. Without one, every search is refused. */
  apiKey: string | undefined;
  fetch?: typeof globalThis.fetch;
};

/**
 * Relays signed-in users' gene searches to the lab's gateway with the app's key, so the key
 * never reaches the page and the gateway cannot be used through the app without an account.
 * Only the gene search is relayed, with checked variables; the gateway's reply passes through
 * unchanged.
 */
export function createScreenGraphql({
  isSignedIn,
  apiKey,
  fetch = globalThis.fetch,
}: ScreenGraphqlOptions) {
  return async function relay(request: Request): Promise<Response> {
    const headers = { "Cache-Control": "no-store" };
    const refuse = (status: number, message: string) =>
      Response.json({ message }, { status, headers });
    if (!(await isSignedIn())) return refuse(401, "Sign in to search");
    if (!apiKey) return refuse(503, "Search is not configured");
    const tooLarge = () => refuse(413, "Search queries are limited to 16 KB");
    // A body declared too large is refused unread; any other, once it passes the limit.
    if (Number(request.headers.get("content-length")) > maxQueryBytes) return tooLarge();
    const body = await readUpTo(request, maxQueryBytes);
    if (!body) return tooLarge();
    const variables = geneVariables(body);
    if (!variables) return refuse(400, "Only gene search is available");

    let reply: Response;
    try {
      reply = await fetch(screenGraphqlEndpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ query: geneQuery, variables }),
        cache: "no-store",
        // Stops when the page drops the search, as each keystroke does, or the gateway hangs.
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(gatewayTimeoutMs)]),
      });
    } catch {
      return refuse(502, "Search is not available");
    }
    const contentType = reply.headers.get("content-type");
    return new Response(reply.body, {
      status: reply.status,
      headers: contentType ? { ...headers, "content-type": contentType } : headers,
    });
  };
}

/**
 * The request's body, read until it passes `limit` bytes, so a large body sent without its
 * length is never held whole; undefined when it is larger.
 */
async function readUpTo(request: Request, limit: number): Promise<Uint8Array | undefined> {
  if (!request.body) return new Uint8Array();
  let size = 0;
  // Failing the stream past the limit stops the read and cancels the rest of the body.
  const limited = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > limit) controller.error(new RangeError("Body is over the limit"));
        else controller.enqueue(chunk);
      },
    }),
  );
  try {
    return new Uint8Array(await new Response(limited).arrayBuffer());
  } catch {
    return undefined;
  }
}

/** The gene search's variables, or undefined when the body asks for anything else. */
function geneVariables(body: Uint8Array): GeneVariables | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || typeof parsed.query !== "string") return undefined;
  if (!/^\s*query\s+Genes\s*\(/.test(parsed.query) || !isRecord(parsed.variables)) return undefined;

  const { assembly, name_prefix, idprefix, version, limit, includealiassearch, ...rest } =
    parsed.variables;
  if (Object.keys(rest).length > 0) return undefined;
  if (typeof assembly !== "string" || !assemblies.has(assembly)) return undefined;
  // The search names a gene or gives an Ensembl ID, never both.
  if ((name_prefix === undefined) === (idprefix === undefined)) return undefined;
  if (name_prefix !== undefined && !isPrefix(name_prefix)) return undefined;
  if (idprefix !== undefined && !isPrefix(idprefix)) return undefined;
  if (version !== undefined && !isCount(version, Number.MAX_SAFE_INTEGER)) return undefined;
  if (limit !== undefined && !isCount(limit, maxLimit)) return undefined;
  if (includealiassearch !== undefined && typeof includealiassearch !== "boolean") {
    return undefined;
  }
  return { assembly, name_prefix, idprefix, version, limit, includealiassearch };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * One name or ID to search for. GraphQL reads a lone string as a one-item list, so the search
 * may send either; more than one is refused.
 */
function isPrefix(value: unknown): value is Prefix {
  const prefix = Array.isArray(value) && value.length === 1 ? value[0] : value;
  return typeof prefix === "string" && prefix.trim().length > 0 && prefix.length <= maxPrefixLength;
}

function isCount(value: unknown, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= max;
}
