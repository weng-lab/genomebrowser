import type { AnyTrackModule, TrackViewport } from "../../modules/types";
import { adaptSvgTrack } from "./svgTrackAdapter";

export type MountedViewport = TrackViewport<unknown, unknown>;

/** One source per module in this mount. No browser, worker or URL is global. */
export function createTrackViewports() {
  const sources = new Map<AnyTrackModule, MountedViewport>();
  return {
    resolve(module: AnyTrackModule) {
      let source = sources.get(module);
      if (!source) {
        source = module.createViewport
          ? (module.createViewport() as MountedViewport)
          : adaptSvgTrack(module);
        sources.set(module, source);
      }
      return source;
    },
    retain(modules: ReadonlySet<AnyTrackModule>) {
      for (const [module, source] of sources) {
        if (!modules.has(module)) {
          sources.delete(module);
          source.dispose?.();
        }
      }
    },
  };
}
