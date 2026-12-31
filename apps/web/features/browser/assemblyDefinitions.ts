import { hg38, mm10 } from "@weng-lab/genomebrowser/genome";

/**
 * Each assembly's default view and complete starter tracks. The server seeds Default tracks
 * from these without loading the renderer modules. The browser adds its ruler separately.
 */
const definitions = [
  {
    assembly: hg38,
    label: "Human (GRCh38/hg38)",
    region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
    reference: "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit",
    defaultTracks: [
      {
        type: "gene",
        base: {
          id: "genes",
          title: "GENCODE 50 basic",
          display: "merged",
          height: 12,
          color: "#4b9560",
        },
        config: {
          url: "https://users.wenglab.org/niship/gencodefiles/human.gencode.v50.basic.annotation.bb",
          tagColors: [{ tag: "MANE_Select", color: "#000000" }],
          highlightColor: "#000000",
          rowHeight: 12,
        },
      },
      {
        type: "ccre-bigbed",
        base: { id: "ccres", title: "Human cCREs", display: "dense", height: 12, color: "#4b9560" },
        config: { url: "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed", rowHeight: 12 },
      },
    ],
  },
  {
    assembly: mm10,
    label: "Mouse (GRCm38/mm10)",
    region: { chromosome: "chr1", start: 10_000_000, end: 10_050_000 },
    reference: "https://hgdownload.soe.ucsc.edu/goldenPath/mm10/bigZips/mm10.2bit",
    defaultTracks: [
      {
        type: "gene",
        base: {
          id: "genes",
          title: "GENCODE M25 basic",
          display: "merged",
          height: 12,
          color: "#4b9560",
        },
        config: {
          url: "https://users.wenglab.org/niship/gencodefiles/mouse.gencode.vM25.basic.annotation.bb",
          tagColors: [
            {
              tag: "MANE_Select",
              color: "#000000",
            },
          ],
          highlightColor: "#000000",
          rowHeight: 12,
        },
      },
      {
        type: "ccre-bigbed",
        base: { id: "ccres", title: "Mouse cCREs", display: "dense", height: 12, color: "#4b9560" },
        config: {
          url: "https://downloads.wenglab.org/mm10-cCREs.DCC.bigBed",
          rowHeight: 12,
        },
      },
    ],
  },
];

export type AssemblyDefinition = (typeof definitions)[number];

export const supportedAssemblies = definitions.map(({ assembly, label }) => ({
  id: assembly.id,
  label,
}));

export const assemblyOptions = supportedAssemblies.map(({ id, label }) => ({ value: id, label }));

export const assemblyDefinition = (id: string) =>
  definitions.find(({ assembly }) => assembly.id === id);

export const assemblyIds = supportedAssemblies.map(({ id }) => id).join(" or ");
