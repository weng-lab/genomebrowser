import type { ModuleRegistry } from "../../modules/registry";
import type { AnyTrackInstance, AnyTrackModule, TrackViewport } from "../../modules/types";
import { adaptSvgTrack } from "./svgTrackAdapter";

export type MountedViewport = TrackViewport<unknown, unknown>;

/** One source per module in this mount. No browser, worker or URL is global. */
export function createTrackViewports() {
  const sources = new Map<AnyTrackModule, MountedViewport>();
  const native = new Set<AnyTrackModule>();
  const rows = new Map<AnyTrackModule, Map<string, unknown>>();
  return {
    isNative: (module: AnyTrackModule) => native.has(module),
    resolve(module: AnyTrackModule) {
      let source = sources.get(module);
      if (!source) {
        const viewport = module.createViewport?.();
        if (viewport) native.add(module);
        source = viewport ? (viewport as MountedViewport) : adaptSvgTrack(module);
        sources.set(module, source);
        source.retainTracks?.(rows.get(module)!);
      }
      return source;
    },
    retain(tracks: readonly AnyTrackInstance[], registry: ModuleRegistry) {
      // A row can return to a ready projection without another fetch. Reconcile
      // ownership from the store, independently of which requests get started.
      rows.clear();
      for (const track of tracks) {
        const module = registry.get(track.type);
        let configs = rows.get(module);
        if (!configs) {
          configs = new Map();
          rows.set(module, configs);
        }
        configs.set(track.base.id, track.config);
      }
      for (const [module, source] of sources) {
        const configs = rows.get(module);
        if (configs) source.retainTracks?.(configs);
        else {
          sources.delete(module);
          native.delete(module);
          source.dispose?.();
        }
      }
    },
  };
}
