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

// The ruler stays on top when tracks are sorted or dragged.
const rulerId = "ruler";
const createRuler = () =>
  rulerModule.create({ base: { id: rulerId, title: "Coordinates" }, config: {} });

/**
 * The app's starting view for each assembly it supports, and the tracks of `createStores` below
 * the ruler. A new session gets the account's Default tracks instead, which start as copies of
 * these: change them together.
 */
const starters = {
  hg38: {
    assembly: hg38,
    label: "Human (GRCh38/hg38)",
    region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
    tracks: () => [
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
  return storesWith(assemblyId, { onlyRuler: false });
}

/** Stores like those of `createStores`, with only the ruler, to add a new session's tracks to. */
export function createRulerStores(assemblyId: string): SessionStores | undefined {
  return storesWith(assemblyId, { onlyRuler: true });
}

function storesWith(assemblyId: string, { onlyRuler }: { onlyRuler: boolean }) {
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
      tracks: [createRuler(), ...(onlyRuler ? [] : starter.tracks())],
      pinnedTrackIds: [rulerId],
    }),
    useRegionGroupStore: createRegionGroupStore(useBrowserStore),
  };
}
