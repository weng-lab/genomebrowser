import { hg38, mm10 } from "@weng-lab/genomebrowser/genome";

/** Shared by the session picker, track imports, and server-side region commands. */
const definitions = [
  {
    assembly: hg38,
    label: "Human (GRCh38/hg38)",
    region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
    reference: "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit",
  },
  {
    assembly: mm10,
    label: "Mouse (GRCm38/mm10)",
    region: { chromosome: "chr1", start: 10_000_000, end: 10_050_000 },
    reference: "https://hgdownload.soe.ucsc.edu/goldenPath/mm10/bigZips/mm10.2bit",
  },
];

export const supportedAssemblies = definitions.map(({ assembly, label }) => ({
  id: assembly.id,
  label,
}));

export const assemblyOptions = supportedAssemblies.map(({ id, label }) => ({ value: id, label }));

export const assemblyDefinition = (id: string) =>
  definitions.find(({ assembly }) => assembly.id === id);

export const assemblyIds = supportedAssemblies.map(({ id }) => id).join(" or ");
