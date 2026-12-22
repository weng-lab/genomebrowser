/** SCREEN's color for each tissue in its expression plots (SCREEN 3.0's `tissueColors`). */
const tissueColors: Partial<Record<string, string>> = {
  liver: "#aabb66",
  nerve: "#fdd800",
  skin: "#6f74b6",
  muscle: "#aba8d4",
  "large intestine": "#ca9855",
  pancreas: "#995724",
  epithelium: "#dd7e6b",
  bone: "#a2c4c9",
  lung: "#a4cd39",
  eye: "#d5a6bd",
  "adrenal gland": "#5eba47",
  uterus: "#c878b2",
  "spinal cord": "#ebe71b",
  spleen: "#778955",
  thyroid: "#186833",
  "small intestine": "#565624",
  prostate: "#818181",
  "urinary bladder": "#a91d22",
  kidney: "#74cac1",
  blood: "#dd4297",
  "bone marrow": "#ea9999",
  embryo: "#93c47d",
  penis: "#144a9f",
  esophagus: "#8b7257",
  nose: "#b5834f",
  stomach: "#ffdd99",
  "connective tissue": "#aca8d3",
  vagina: "#ef5898",
  gallbladder: "#674ea7",
  adipose: "#f26822",
  placenta: "#7bcb54",
  limb: "#5f58ed",
  "blood vessel": "#ee2124",
  brain: "#ebe71b",
  heart: "#652c90",
  breast: "#4ac2c5",
  ovary: "#e1aed0",
  intestine: "#565624",
  trachea: "#c27ba0",
  thymus: "#8e7cc3",
  testis: "#aaabab",
};

/** SCREEN's color for a tissue it has none for. */
const missingTissueColor = "#000000";

/** The gateway's reply to {@link geneExpressionQuery}, whose fields GraphQL may leave null. */
export type GeneExpressionReply = {
  gene_dataset: {
    accession: string;
    biosample: string | null;
    tissue: string | null;
    assay_term_name: string | null;
    gene_quantification_files: { quantifications: { tpm: number | null }[] | null }[] | null;
  }[];
};

/** What a tissue is called when SCREEN doesn't name one, as SCREEN shows it. */
const unknownTissue = "NA";

/** Every RNA-seq experiment SCREEN has, with each replicate's TPM for one gene. */
export const geneExpressionQuery = `
  query GeneExpression($assembly: String!, $gene_id: String!) {
    gene_dataset(processed_assembly: $assembly) {
      accession
      biosample
      tissue
      assay_term_name
      gene_quantification_files(assembly: $assembly) {
        quantifications(gene_id_prefix: [$gene_id]) {
          tpm
        }
      }
    }
  }
`;

/** An Ensembl gene ID without its version, as the gateway looks genes up, or undefined. */
export function ensemblGeneId(geneId: string): string | undefined {
  const [id] = geneId.split(".");
  return /^ENS(MUS)?G\d{11}$/.test(id) ? id : undefined;
}

/** One RNA-seq experiment's mean TPM across its replicates. */
export type ExpressionSample = { accession: string; biosample: string; tpm: number };

/** A tissue's experiments, in SCREEN's color for it. */
export type TissueExpression = {
  tissue: string;
  color: string;
  samples: ExpressionSample[];
  median: number;
  max: number;
};

function median(sorted: number[]) {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The gene's expression in each tissue as SCREEN first plots it: each experiment's mean TPM
 * across its replicates, total RNA-seq only on GRCh38 and every RNA-seq on mm10, tissues with the
 * highest TPM first. Replicates without a TPM for the gene are left out, as are experiments
 * with none.
 */
export function tissueExpression(reply: GeneExpressionReply, assembly: string): TissueExpression[] {
  const tissues = new Map<string, ExpressionSample[]>();
  for (const experiment of reply.gene_dataset) {
    if (assembly === "GRCh38" && experiment.assay_term_name !== "total RNA-seq") continue;
    const tpms = (experiment.gene_quantification_files ?? []).flatMap(({ quantifications }) => {
      const tpm = quantifications?.[0]?.tpm;
      return typeof tpm === "number" ? [tpm] : [];
    });
    if (!tpms.length) continue;
    const tpm = tpms.reduce((sum, value) => sum + value, 0) / tpms.length;
    const tissue = experiment.tissue ?? unknownTissue;
    const samples = tissues.get(tissue) ?? [];
    samples.push({ accession: experiment.accession, biosample: experiment.biosample ?? "", tpm });
    tissues.set(tissue, samples);
  }
  return [...tissues]
    .map(([tissue, samples]) => {
      const tpms = samples.map(({ tpm }) => tpm).sort((a, b) => a - b);
      return {
        tissue,
        color: tissueColors[tissue] ?? missingTissueColor,
        samples,
        median: median(tpms),
        max: tpms[tpms.length - 1],
      };
    })
    .sort((a, b) => b.max - a.max);
}
