import { singleRecordBigBed } from "./bigBed.ts";

// Positional BigGenePred columns after chromosome, start, and end.
const rawFields = {
  name: "ENST000001",
  score: "960",
  strand: "+",
  thickStart: "110",
  thickEnd: "190",
  reserved: "255,0,0",
  blockCount: "2",
  blockSizes: "20,50,",
  chromStarts: "0,50,",
  name2: "TP53-201",
  cdsStartStat: "cmpl",
  cdsEndStat: "cmpl",
  exonFrames: "0,1,",
  type: "coding",
  geneName: "ENSG000001",
  geneName2: "TP53",
  geneType: "protein_coding",
};

type Columns = Partial<typeof rawFields>;

export function transcriptFile(
  overrides: Columns = {},
  extra = ["MANE_Select,Ensembl_canonical,MANE_Select", '{"havana_transcript":"OTTHUMT000001"}'],
  end = 200,
  autoSql?: string,
) {
  return singleRecordBigBed([...Object.values({ ...rawFields, ...overrides }), ...extra], {
    end,
    standardColumns: 12,
    autoSql,
  });
}
