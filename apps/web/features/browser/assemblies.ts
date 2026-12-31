import {
  createBrowserStore,
  createTrackStore,
  type GenomeBrowserStores,
} from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { assemblyDefinition } from "./assemblyDefinitions";
import { createRegionGroupStore, type RegionGroupStoreInstance } from "./regions/regionGroups";
import { withScreenDetails } from "./screenDetails";
import { trackModule } from "./trackModules";

export { supportedAssemblies } from "./assemblyDefinitions";

/** A session's browser and track stores, with the groups of its saved regions. */
export type SessionStores = GenomeBrowserStores & {
  useRegionGroupStore: RegionGroupStoreInstance;
};

// The ruler stays on top when tracks are sorted or dragged.
const rulerId = "ruler";
const createRuler = () =>
  rulerModule.create({ base: { id: rulerId, title: "Coordinates" }, config: {} });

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
  const starter = assemblyDefinition(assemblyId);
  if (!starter) return undefined;
  const tracks = onlyRuler
    ? []
    : starter.defaultTracks.map(({ type, ...input }) => trackModule(type)!.create(input));
  const useBrowserStore = createBrowserStore({
    assembly: starter.assembly,
    region: starter.region,
  });
  return {
    useBrowserStore,
    useTrackStore: createTrackStore({
      modules: withScreenDetails(firstPartyTrackModules, starter.assembly.id),
      tracks: [createRuler(), ...tracks],
      pinnedTrackIds: [rulerId],
    }),
    useRegionGroupStore: createRegionGroupStore(useBrowserStore),
  };
}
