import type { ClinGenItem } from "./fetch";

type Field = { label: string; value: string };
type Link = { label: string; url: string };
type Annotation = { summary: Field[]; details: Field[]; links: Link[] };

export function clinGenAnnotation(item: ClinGenItem): Annotation {
  switch (item.dataset) {
    case "clinGenHaplo":
      return dosageAnnotation(item, item.haploScore, item.haploDescription);
    case "clinGenTriplo":
      return dosageAnnotation(item, item.triploScore, item.triploDescription);
    case "clinGenGeneDisease":
      return {
        summary: fields(["Gene", item.geneSymbol], ["Validity", item.Classification]),
        details: fields(
          ["HGNC ID", item.HGNCid],
          ["MONDO ID", item.MONDOid],
          ["Inheritance", item.Inheritance],
          ["SOP version", item.SOPversion],
          ["Curated", item.DateCurated],
        ),
        links: item.ClinGenURL
          ? safeLink(
              "ClinGen evidence summary",
              /^https?:\/\//i.test(item.ClinGenURL)
                ? item.ClinGenURL
                : "https://search.clinicalgenome.org/kb/gene-validity/" +
                    encodeURIComponent(item.ClinGenURL),
            )
          : [],
      };
    case "clinGenCspec":
      return {
        summary: fields(["Disease", item.disease], ["Panel", item.panel], ["Status", item.status]),
        details: [],
        links: [
          ...sourceLinks(item.disease, "ClinGen criteria specification"),
          ...sourceLinks(item.panel, "ClinGen expert panel"),
        ],
      };
  }
}

function dosageAnnotation(
  item: Extract<ClinGenItem, { dataset: "clinGenHaplo" | "clinGenTriplo" }>,
  score: string,
  evidence: string,
): Annotation {
  return {
    summary: fields(["Score", score], ["Evidence", evidence]),
    details: fields(
      ["Gene or region", item.geneSymbol],
      ["Gene or region ID", item.geneId],
      ["Cytoband", item.cytoBand],
      ["Evaluated", item.dateLastEvaluated],
      ["MONDO ID", item.mondoID],
      [
        "PubMed IDs",
        [item.PMID1, item.PMID2, item.PMID3, item.PMID4, item.PMID5, item.PMID6]
          .filter(Boolean)
          .join(", "),
      ],
    ),
    links: safeLink("ClinGen dosage sensitivity", item.url),
  };
}

function fields(...entries: [label: string, value: string][]): Field[] {
  return entries
    .map(([label, value]) => ({ label, value: sourceText(value) }))
    .filter(({ value }) => value !== "");
}

const entities: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&nbsp;": " ",
  "&#39;": "'",
};

function sourceText(html: string) {
  return html
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (entity) => entities[entity] ?? entity)
    .trim();
}

function sourceLinks(html: string, label: string): Link[] {
  const urls = new Set(
    [...html.matchAll(/<a\b[^>]*\s+href\s*=\s*(["'])(.*?)\1/gi)].map((match) =>
      sourceText(match[2]),
    ),
  );
  return [...urls].flatMap((url) => safeLink(label, url));
}

function safeLink(label: string, url: string): Link[] {
  const parsed = URL.parse(url);
  if (
    !parsed ||
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    return [];
  }
  return [{ label, url: parsed.href }];
}
