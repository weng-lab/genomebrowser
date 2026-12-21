import {
  createBrowserStore,
  createTrackStore,
  hg38,
  type GenomeBrowserStores,
} from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { ccreBigBedModule } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { createRegionGroupStore, type RegionGroupStoreInstance } from "./regions/regionGroups";
import { withScreenDetails } from "./screenDetails";

/** A session's browser and track stores, with the groups of its saved regions. */
export type SessionStores = GenomeBrowserStores & {
  useRegionGroupStore: RegionGroupStoreInstance;
};

/** The app's starting view and tracks for each assembly it supports. */
const starters = {
  hg38: {
    assembly: hg38,
    label: "Human (GRCh38/hg38)",
    region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
    tracks: () => [
      rulerModule.create({ base: { id: "ruler", title: "Coordinates" }, config: {} }),
      geneModule.create({
        base: { id: "genes", title: "GENCODE 50 basic", display: "merged" },
        config: {
          url: "https://users.wenglab.org/niship/gencodefiles/human.gencode.v50.basic.annotation.bb",
        },
      }),
      ccreBigBedModule.create({
        base: { id: "ccres", title: "Human cCREs" },
        config: { url: "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed" },
      }),
    ],
    // The ruler stays on top when tracks are sorted or dragged.
    pinnedTrackIds: ["ruler"],
  },
};

/** Assemblies a new session can use, for choosing one. */
export const supportedAssemblies = Object.values(starters).map(({ assembly, label }) => ({
  id: assembly.id,
  label,
}));

/**
 * New browser, track, and region-group stores for an assembly, starting at its default
 * view, tracks, and pins with no groups, or undefined for an unsupported assembly. Every
 * first-party track module is registered so a restored session can contain any of their tracks,
 * with gene and cCRE details that link to SCREEN.
 */
export function createStores(assemblyId: string): SessionStores | undefined {
  const starter = Object.values(starters).find(({ assembly }) => assembly.id === assemblyId);
  if (!starter) return undefined;
  const useBrowserStore = createBrowserStore({
    assembly: starter.assembly,
    region: starter.region,
  });
  return {
    useBrowserStore,
    useTrackStore: createTrackStore({
      modules: withScreenDetails(firstPartyTrackModules, starter.assembly.id),
      tracks: starter.tracks(),
      pinnedTrackIds: starter.pinnedTrackIds,
    }),
    useRegionGroupStore: createRegionGroupStore(useBrowserStore),
  };
}
