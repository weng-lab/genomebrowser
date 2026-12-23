/**
 * SCREEN's cCRE classes in SCREEN's order, with the names and colors SCREEN shows them in (SCREEN
 * 3.0's `CCRE_CLASSES`, `CLASS_DESCRIPTIONS`, and `CLASS_COLORS`).
 */
export const ccreClasses = [
  { code: "PLS", name: "Promoter", color: "#FF0000" },
  { code: "pELS", name: "Proximal Enhancer", color: "#FFA700" },
  { code: "dELS", name: "Distal Enhancer", color: "#FFCD00" },
  { code: "CA-H3K4me3", name: "CA-H3K4me3", color: "#ffaaaa" },
  { code: "CA-CTCF", name: "CA-CTCF", color: "#00B0F0" },
  { code: "CA-TF", name: "CA-TF", color: "#be28e5" },
  { code: "CA", name: "CA", color: "#06DA93" },
  { code: "TF", name: "TF", color: "#d876ec" },
  { code: "InActive", name: "Low CA", color: "#e1e1e1" },
  { code: "noclass", name: "Unclassified", color: "#8c8c8c" },
] as const;

export type CcreClass = (typeof ccreClasses)[number]["code"];

/** One experiment's z-score for a cCRE, as SCREEN's gateway lists them. */
type ZScoreEntry = [
  experimentAccession: string,
  /** `NA` for an experiment not run through the ENCODE pipeline, whose score means nothing. */
  fileAccession: string,
  assay: string,
  biosample: string,
  displayName: string | null,
  ontology: string | null,
  sampleType: string | null,
  lifeStage: string | null,
  score: number,
  /** Whether a transcription factor binds the cCRE in the biosample. */
  boundByTf: "yes" | "no" | "na",
];

/** The assays whose highest z-score across biosamples SCREEN shows for a cCRE, in its order. */
const maxZScoreAssays = [
  { assay: "DNase", field: "dnase_max_zscore" },
  { assay: "ATAC", field: "atac_max_zscore" },
  { assay: "H3K4me3", field: "h3k4me3_max_zscore" },
  { assay: "H3K27ac", field: "h3k27ac_max_zscore" },
  { assay: "CTCF", field: "ctcf_max_zscore" },
] as const;

type MaxZScoreField = (typeof maxZScoreAssays)[number]["field"];

/** The gateway's reply to {@link ccreZScoresQuery}: none for an accession it doesn't know. */
export type CcreZScoresReply = {
  getcCREZScoresQuery: ({
    /** The cCRE's cell type agnostic class. */
    ccre_group: string;
    midccre_nearestgenes: { distance: number }[];
    zscores: ZScoreEntry[];
  } & Record<MaxZScoreField, number | null>)[];
};

/**
 * A cCRE's cell type agnostic class and its highest z-score in each assay across biosamples, its
 * z-scores in every biosample, and its distance to the nearest gene's TSS.
 */
export const ccreZScoresQuery = `
  query CcreZScores($assembly: String!, $accession: String!) {
    getcCREZScoresQuery(
      assembly: $assembly
      accession: [$accession]
      nearbygeneslimit: 1
      include_biosample_details: false
    ) {
      ccre_group
      dnase_max_zscore
      atac_max_zscore
      h3k4me3_max_zscore
      h3k27ac_max_zscore
      ctcf_max_zscore
      midccre_nearestgenes {
        distance
      }
      zscores
    }
  }
`;

/**
 * A cCRE's class across all biosamples, as SCREEN's "Cell Type Agnostic Classification" table
 * shows it: the class, and each assay's highest z-score, null where no biosample has its data.
 */
export type CellTypeAgnosticClassification = {
  ccreClass: string;
  maxZScores: { assay: string; score: number | null }[];
};

/** A cCRE's cell type agnostic class. Undefined when the gateway knows no such cCRE. */
export function cellTypeAgnosticClassification(
  reply: CcreZScoresReply,
): CellTypeAgnosticClassification | undefined {
  const [ccre] = reply.getcCREZScoresQuery;
  if (!ccre) return undefined;
  return {
    ccreClass: ccre.ccre_group,
    maxZScores: maxZScoreAssays.map(({ assay, field }) => ({ assay, score: ccre[field] ?? null })),
  };
}

/** A z-score above which a signal counts as high. */
const high = 1.64;

type Scores = { dnase?: number; h3k4me3?: number; h3k27ac?: number; ctcf?: number };

/** A cCRE's class in one biosample, by SCREEN 3.0's `classifyCcre`. */
function classify(scores: Scores, boundByTf: boolean, distanceToTss: number): CcreClass {
  if (scores.dnase === undefined) return "noclass";
  const h3k4me3 = scores.h3k4me3 ?? -Infinity;
  const h3k27ac = scores.h3k27ac ?? -Infinity;
  const ctcf = scores.ctcf ?? -Infinity;
  if (scores.dnase <= high) return boundByTf ? "TF" : "InActive";
  if (h3k4me3 > high) {
    if (distanceToTss <= 200) return "PLS";
    if (h3k27ac <= high) return "CA-H3K4me3";
  }
  if (h3k27ac > high) return distanceToTss <= 2000 ? "pELS" : "dELS";
  if (ctcf > high) return "CA-CTCF";
  return boundByTf ? "CA-TF" : "CA";
}

const assays: Partial<Record<string, keyof Scores>> = {
  DNase: "dnase",
  H3K4me3: "h3k4me3",
  H3K27ac: "h3k27ac",
  CTCF: "ctcf",
};

/**
 * How many of the Core Collection's biosamples, those with DNase, H3K4me3, H3K27ac, and CTCF
 * data, put the cCRE in each class, by SCREEN's rules. Every class is counted, in SCREEN's order,
 * zero or not. Undefined when the gateway knows no such cCRE.
 */
export function coreCollectionClasses(
  reply: CcreZScoresReply,
): Record<CcreClass, number> | undefined {
  const [ccre] = reply.getcCREZScoresQuery;
  if (!ccre) return undefined;
  const distanceToTss = ccre.midccre_nearestgenes[0]?.distance ?? Infinity;
  const biosamples = new Map<string, { scores: Scores; boundByTf: boolean }>();
  for (const [, fileAccession, assay, name, , , , , score, boundByTf] of ccre.zscores) {
    // An experiment outside the pipeline has no real score, so it isn't the biosample's.
    if (fileAccession === "NA") continue;
    // Each row says whether a transcription factor binds there. As in SCREEN 3.0's
    // `parseBiosampleRows`, the biosample's first row, of any assay, says so for all of them.
    const biosample = biosamples.get(name) ?? { scores: {}, boundByTf: boundByTf === "yes" };
    biosamples.set(name, biosample);
    const key = assays[assay];
    // ATAC plays no part in a class.
    if (!key) continue;
    // The gateway lists each biosample's assay once. Were one listed twice, the later row would
    // count, as in SCREEN's `parseBiosampleRows`, so the bar matches SCREEN's either way.
    biosample.scores[key] = score;
  }
  const counts = Object.fromEntries(ccreClasses.map(({ code }) => [code, 0])) as Record<
    CcreClass,
    number
  >;
  for (const { scores, boundByTf } of biosamples.values()) {
    const core = Object.values(assays).every((key) => scores[key!] !== undefined);
    if (core) counts[classify(scores, boundByTf, distanceToTss)]++;
  }
  return counts;
}
