import type { TrackStore } from "@weng-lab/genomebrowser";
import { adaptTrackSelectInteraction } from "./collectionInteraction";
import type { TrackSelectInteractionResolver } from "./collectionInteraction";
import type { CompiledTrackCollections } from "./collectionCompilation";

export function getReconciledTracks({
  compiledCollections,
  tracks,
  selectedTrackIds,
  registry,
  maxTracks,
  resolveTrackInteraction,
}: {
  compiledCollections: CompiledTrackCollections;
  tracks: TrackStore["tracks"];
  selectedTrackIds: readonly string[];
  registry: TrackStore["registry"];
  maxTracks: number;
  resolveTrackInteraction?: TrackSelectInteractionResolver;
}): TrackStore["tracks"] {
  const collectionTracksById = compiledCollections.tracksById;
  const entries = selectedTrackEntries(selectedTrackIds, collectionTracksById, maxTracks);

  const existingTracksById = new Map(tracks.map((track) => [track.base.id, track]));
  const nonCollectionTracks = tracks.filter((track) => !collectionTracksById.has(track.base.id));
  const selectedTracks = entries.map((entry) => {
    const id = entry.qualifiedTrackId;
    const existingTrack = existingTracksById.get(id);
    const track = {
      ...(existingTrack ??
        registry.get(entry.track.type).create({
          base: { ...entry.track.base, id },
          config: entry.track.config,
          ...(entry.track.metadata !== undefined ? { metadata: entry.track.metadata } : {}),
        })),
      source: "host" as const,
    };
    if (!resolveTrackInteraction) {
      return track;
    }

    const resolvedInteraction = resolveTrackInteraction(entry);
    const { interaction: _interaction, ...trackWithoutInteraction } = track;
    if (resolvedInteraction === undefined) {
      return trackWithoutInteraction;
    }

    return {
      ...trackWithoutInteraction,
      interaction: adaptTrackSelectInteraction(resolvedInteraction, {
        collectionId: entry.collectionId,
        authoredTrackId: entry.track.base.id,
        metadata: entry.track.metadata ?? {},
      }),
    };
  });

  return [...nonCollectionTracks, ...selectedTracks];
}

export function assertValidCollectionTrackIds(
  compiledCollections: CompiledTrackCollections,
  selectedTrackIds: readonly string[],
  maxTracks: number,
) {
  selectedTrackEntries(selectedTrackIds, compiledCollections.tracksById, maxTracks);
}

function selectedTrackEntries(
  selectedTrackIds: readonly string[],
  collectionTracksById: CompiledTrackCollections["tracksById"],
  maxTracks: number,
) {
  if (selectedTrackIds.length > maxTracks) {
    throw new Error(
      `Track selection count ${selectedTrackIds.length.toLocaleString()} exceeds the maximum of ${maxTracks.toLocaleString()}`,
    );
  }

  const seen = new Set<string>();
  return selectedTrackIds.map((id) => {
    if (seen.has(id)) {
      throw new Error(`Duplicate track selection id: ${id}`);
    }
    const entry = collectionTracksById.get(id);
    if (!entry) {
      throw new Error(`Unknown track selection id: ${id}`);
    }
    seen.add(id);
    return entry;
  });
}
