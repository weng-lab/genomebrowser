import { createAssemblyDefinition } from "./assembly.js";

export const hg38 = createAssemblyDefinition({
  id: "hg38",
  chromosomes: {
    chr1: 248_956_422,
    chr2: 242_193_529,
    chr3: 198_295_559,
    chr4: 190_214_555,
    chr5: 181_538_259,
    chr6: 170_805_979,
    chr7: 159_345_973,
    chr8: 145_138_636,
    chr9: 138_394_717,
    chr10: 133_797_422,
    chr11: 135_086_622,
    chr12: 133_275_309,
    chr13: 114_364_328,
    chr14: 107_043_718,
    chr15: 101_991_189,
    chr16: 90_338_345,
    chr17: 83_257_441,
    chr18: 80_373_285,
    chr19: 58_617_616,
    chr20: 64_444_167,
    chr21: 46_709_983,
    chr22: 50_818_468,
    chrX: 156_040_895,
    chrY: 57_227_415,
    chrM: 16_569,
  },
});

export const mm10 = createAssemblyDefinition({
  id: "mm10",
  chromosomes: {
    chr1: 195_471_971,
    chr2: 182_113_224,
    chr3: 160_039_680,
    chr4: 156_508_116,
    chr5: 151_834_684,
    chr6: 149_736_546,
    chr7: 145_441_459,
    chr8: 129_401_213,
    chr9: 124_595_110,
    chr10: 130_694_993,
    chr11: 122_082_543,
    chr12: 120_129_022,
    chr13: 120_421_639,
    chr14: 124_902_244,
    chr15: 104_043_685,
    chr16: 98_207_768,
    chr17: 94_987_271,
    chr18: 90_702_639,
    chr19: 61_431_566,
    chrX: 171_031_299,
    chrY: 91_744_698,
    chrM: 16_299,
  },
});

export const ce11 = createAssemblyDefinition({
  id: "ce11",
  chromosomes: {
    chrI: 15_072_434,
    chrII: 15_279_421,
    chrIII: 13_783_801,
    chrIV: 17_493_829,
    chrV: 20_924_180,
    chrX: 17_718_942,
    chrM: 13_794,
  },
});

export const dm6 = createAssemblyDefinition({
  id: "dm6",
  chromosomes: {
    chr2L: 23_513_712,
    chr2R: 25_286_936,
    chr3L: 28_110_227,
    chr3R: 32_079_331,
    chr4: 1_348_131,
    chrX: 23_542_271,
    chrY: 3_667_352,
    chrM: 19_524,
  },
});

export const tair10 = createAssemblyDefinition({
  id: "tair10",
  chromosomes: {
    Chr1: 30_427_671,
    Chr2: 19_698_289,
    Chr3: 23_459_830,
    Chr4: 18_585_056,
    Chr5: 26_975_502,
    ChrM: 366_924,
    ChrC: 154_478,
  },
});
