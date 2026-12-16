import { createFetchSignature } from "../../modules/fetchOnChange";

/**
 * What a track's selected feature depends on: the track's type, whose `detailsComponent` renders
 * it, and what the track fetches. Details are stale once it changes.
 */
export function detailsSignature(
  module: Parameters<typeof createFetchSignature>[0],
  track: { type: string; config: unknown },
): string {
  return JSON.stringify([track.type, createFetchSignature(module, track)]);
}
