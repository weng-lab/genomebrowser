import { expect, it } from "vitest";
import { coreCollectionClasses, type CcreZScoresReply } from "../../features/browser/ccreActivity";

type Row = CcreZScoresReply["getcCREZScoresQuery"][number]["zscores"][number];

/** One experiment's z-score for the cCRE in `biosample`. */
const row = (
  biosample: string,
  assay: string,
  score: number,
  boundByTf: Row[9] = "no",
  fileAccession = `ENCFF${assay}`,
): Row => [
  `ENCSR${assay}`,
  fileAccession,
  assay,
  biosample,
  null,
  null,
  null,
  null,
  score,
  boundByTf,
];

/** The Core Collection's classes for a distal cCRE with these z-scores, leaving out empty classes. */
function classes(zscores: Row[]) {
  const counts = coreCollectionClasses({
    getcCREZScoresQuery: [
      {
        ccre_group: "dELS",
        midccre_nearestgenes: [{ distance: 50_000 }],
        zscores,
        dnase_max_zscore: null,
        atac_max_zscore: null,
        h3k4me3_max_zscore: null,
        h3k27ac_max_zscore: null,
        ctcf_max_zscore: null,
      },
    ],
  });
  return Object.fromEntries(Object.entries(counts ?? {}).filter(([, count]) => count > 0));
}

const core = (biosample: string, h3k27ac: number) => [
  row(biosample, "DNase", 3),
  row(biosample, "H3K4me3", 0),
  row(biosample, "CTCF", 0),
  row(biosample, "H3K27ac", h3k27ac),
];

it("counts each Core Collection biosample once, by SCREEN's classes", () => {
  expect(classes([...core("liver", 3), ...core("lung", 0)])).toEqual({ dELS: 1, CA: 1 });
});

it("lets an assay's later row count when the gateway lists it twice for a biosample, as SCREEN does", () => {
  const liver = core("liver", 3);
  expect(classes([...liver, row("liver", "H3K27ac", 0)])).toEqual({ CA: 1 });
  expect(classes([row("liver", "H3K27ac", 0), ...liver])).toEqual({ dELS: 1 });
});

it("takes whether a transcription factor binds from the biosample's first row, as SCREEN does", () => {
  // Low DNase, so the biosample is TF only if a transcription factor binds there.
  const quiet = (biosample: string) => [
    row(biosample, "H3K4me3", 0),
    row(biosample, "H3K27ac", 0),
    row(biosample, "CTCF", 0),
  ];
  expect(classes([row("liver", "DNase", 0, "yes"), ...quiet("liver")])).toEqual({ TF: 1 });
  expect(
    classes([
      row("liver", "DNase", 0),
      ...quiet("liver").map((r) => [...r.slice(0, 9), "yes"] as Row),
    ]),
  ).toEqual({ InActive: 1 });
  // The first row counts even when it's ATAC, which plays no other part in a class,
  expect(
    classes([row("liver", "ATAC", 2, "yes"), row("liver", "DNase", 0), ...quiet("liver")]),
  ).toEqual({ TF: 1 });
  // but not when it's an experiment outside the pipeline.
  expect(
    classes([row("liver", "DNase", 0, "yes", "NA"), row("liver", "DNase", 0), ...quiet("liver")]),
  ).toEqual({ InActive: 1 });
});
