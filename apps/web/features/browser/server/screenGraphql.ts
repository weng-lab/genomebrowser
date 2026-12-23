import "server-only";
import { readJsonBody } from "../../../platform/server/readJsonBody";
import { ccreZScoresQuery } from "../ccreActivity";
import { geneExpressionQuery } from "../geneExpression";
import { ensemblGeneId, isCcreAccession } from "../screenSearch";

/**
 * The lab's GraphQL gateway, which the browser's gene, SNP, and cCRE search reads, as do the
 * SCREEN plots in a feature's details.
 */
export const screenGraphqlEndpoint = "https://screen.api.wenglab.org/graphql";

/** Lookups are small queries; anything larger is refused. */
const maxQueryBytes = 16 * 1024;

/** How long the gateway has to answer a lookup before the relay gives up on it. */
const gatewayTimeoutMs = 10_000;

/**
 * The gene, SNP, and cCRE lookups `@weng-lab/ui-components` sends, by operation name. The relay
 * sends its own copy of each, never the page's text, so the key can only run these lookups.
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

const snpQuery = `
  query suggestions($assembly: String!, $snpid: String!, $limit: Int) {
    snpAutocompleteQuery(assembly: $assembly, snpid: $snpid, limit: $limit) {
      id
      coordinates {
        chromosome
        start
        end
      }
    }
  }
`;

const ccreQuery = `
  query cCREAutocompleteQuery(
    $accession: [String!]
    $accession_prefix: [String!]
    $assembly: String!
    $includeiCREs: Boolean
    $limit: Int
  ) {
    cCREAutocompleteQuery(
      includeiCREs: $includeiCREs
      assembly: $assembly
      limit: $limit
      accession: $accession
      accession_prefix: $accession_prefix
    ) {
      accession
      isiCRE
      coordinates {
        chromosome
        start
        end
      }
    }
  }
`;

/** The assemblies searched, in lower case: the search sends `GRCh38` for cCREs and `grch38` otherwise. */
const assemblies = new Set(["grch38", "mm10"]);
const maxPrefixLength = 100;
const maxLimit = 50;

type Prefix = string | [string];
type Variables = Record<string, unknown>;

/** One lookup the relay runs: its own query text, and the page's variables once checked. */
type Lookup = { query: string; variables: (variables: Variables) => Variables | undefined };

const lookups: Record<string, Lookup> = {
  Genes: { query: geneQuery, variables: geneVariables },
  suggestions: { query: snpQuery, variables: snpVariables },
  cCREAutocompleteQuery: { query: ccreQuery, variables: ccreVariables },
  // A cCRE's z-scores in every biosample, for how its details plot SCREEN's classes.
  CcreZScores: { query: ccreZScoresQuery, variables: ccreZScoresVariables },
  // A gene's TPM in every RNA-seq experiment, for how its details plot its expression by tissue.
  GeneExpression: { query: geneExpressionQuery, variables: geneExpressionVariables },
};

type ScreenGraphqlOptions = {
  /** Returns whether the caller is signed in. Only signed-in users may relay lookups. */
  isSignedIn: () => Promise<boolean>;
  /** The gateway's key, kept on the server. Without one, every lookup is refused. */
  apiKey: string | undefined;
  fetch?: typeof globalThis.fetch;
};

/**
 * Relays signed-in users' gene, SNP, and cCRE searches, and the lookups behind a feature's SCREEN
 * plots, to the lab's gateway with the app's key, so the key never reaches the page and the
 * gateway cannot be used through the app without an account. Only those lookups are relayed,
 * with checked variables; the gateway's successful replies pass through unchanged, and any other
 * reply is a 502.
 */
const refused = "Only gene, SNP, and cCRE lookups are available";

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
    let body: unknown;
    try {
      body = await readJsonBody(request, {
        maxBytes: maxQueryBytes,
        tooLarge: () => new RangeError(),
        invalid: () => new SyntaxError(),
      });
    } catch (cause) {
      if (cause instanceof RangeError) return refuse(413, "Search queries are limited to 16 KB");
      return refuse(400, refused);
    }
    const lookup = lookupOf(body);
    if (!lookup) return refuse(400, refused);

    let reply: Response;
    try {
      reply = await fetch(screenGraphqlEndpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(lookup),
        cache: "no-store",
        // Stops when the page drops the search, as each keystroke does, or the gateway hangs.
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(gatewayTimeoutMs)]),
      });
    } catch {
      return refuse(502, "Search is not available");
    }
    // Only the relay answers 503, for a missing key, so the page can tell that from the gateway
    // being down.
    if (!reply.ok) {
      await reply.body?.cancel();
      return refuse(502, "Search is not available");
    }
    const contentType = reply.headers.get("content-type");
    return new Response(reply.body, {
      status: reply.status,
      headers: contentType ? { ...headers, "content-type": contentType } : headers,
    });
  };
}

/** The query and checked variables to send for `parsed`, or undefined when it asks for anything else. */
function lookupOf(parsed: unknown): { query: string; variables: Variables } | undefined {
  if (!isRecord(parsed) || typeof parsed.query !== "string" || !isRecord(parsed.variables)) {
    return undefined;
  }
  const name = /^\s*query\s+(\w+)\s*\(/.exec(parsed.query)?.[1];
  const lookup = name === undefined || !Object.hasOwn(lookups, name) ? undefined : lookups[name];
  const variables = lookup?.variables(parsed.variables);
  return lookup && variables ? { query: lookup.query, variables } : undefined;
}

/** The gene search's variables, or undefined when they ask for anything else. */
function geneVariables(variables: Variables): Variables | undefined {
  const { assembly, name_prefix, idprefix, version, limit, includealiassearch, ...rest } =
    variables;
  if (Object.keys(rest).length > 0 || !isAssembly(assembly)) return undefined;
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

/** The SNP search's variables, such as an rsID's start, or undefined when they ask for anything else. */
function snpVariables(variables: Variables): Variables | undefined {
  const { assembly, snpid, limit, ...rest } = variables;
  if (Object.keys(rest).length > 0 || !isAssembly(assembly)) return undefined;
  if (typeof snpid !== "string" || !isPrefix(snpid)) return undefined;
  if (limit !== undefined && !isCount(limit, maxLimit)) return undefined;
  return { assembly, snpid, limit };
}

/** The cCRE search's variables, by a whole accession or its start, or undefined otherwise. */
function ccreVariables(variables: Variables): Variables | undefined {
  const { assembly, accession, accession_prefix, includeiCREs, limit, ...rest } = variables;
  if (Object.keys(rest).length > 0 || !isAssembly(assembly)) return undefined;
  // The search gives a whole accession or the start of one, never both.
  if ((accession === undefined) === (accession_prefix === undefined)) return undefined;
  if (accession !== undefined && !isPrefix(accession)) return undefined;
  if (accession_prefix !== undefined && !isPrefix(accession_prefix)) return undefined;
  if (includeiCREs !== undefined && typeof includeiCREs !== "boolean") return undefined;
  if (limit !== undefined && !isCount(limit, maxLimit)) return undefined;
  return { assembly, accession, accession_prefix, includeiCREs, limit };
}

/** The z-score lookup's variables: one cCRE by its whole accession, or undefined otherwise. */
function ccreZScoresVariables(variables: Variables): Variables | undefined {
  const { assembly, accession, ...rest } = variables;
  if (Object.keys(rest).length > 0 || !isAssembly(assembly)) return undefined;
  if (typeof accession !== "string" || !isCcreAccession(accession)) return undefined;
  return { assembly, accession };
}

/** The expression lookup's variables: one gene by its Ensembl ID, unversioned, or undefined otherwise. */
function geneExpressionVariables(variables: Variables): Variables | undefined {
  const { assembly, gene_id, ...rest } = variables;
  if (Object.keys(rest).length > 0 || !isAssembly(assembly)) return undefined;
  if (typeof gene_id !== "string" || ensemblGeneId(gene_id) !== gene_id) return undefined;
  return { assembly, gene_id };
}

const isAssembly = (value: unknown): value is string =>
  typeof value === "string" && assemblies.has(value.toLowerCase());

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
