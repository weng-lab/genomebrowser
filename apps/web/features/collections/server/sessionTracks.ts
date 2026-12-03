import "server-only";
import { z } from "zod";
import type { SessionService } from "../../sessions/server/service";
import { SessionError } from "../../sessions/server/sessions";
import { CollectionsError, deleteTracksInputSchema, trackIdSchema } from "../schema";
import { planTrackAdditions, withoutTracks, type TrackAdditionSummary } from "../sessionTracks";
import type { Collections } from "./collections";

/** The acting user's collections and live sessions, which these operations change together. */
export type CollectionSessions = { collections: Collections; sessions: SessionService };

export const sessionTracksInputSchema = z.strictObject({
  trackIds: z.array(trackIdSchema).min(1).max(200),
  /** What to do with tracks the session has. They are skipped by default. */
  onExisting: z.enum(["skip", "replace"]).default("skip"),
});
export type SessionTracksInput = z.input<typeof sessionTracksInputSchema>;

/**
 * Add saved or Library tracks to one of the user's saved sessions, below its tracks, whether or
 * not a tab has it open; open tabs show the change. Tracks the session has are skipped or reset
 * to their entries, as `onExisting` says. Adds every new track or none.
 */
export async function addTracksToSession(
  { collections, sessions }: CollectionSessions,
  sessionId: string,
  input: SessionTracksInput,
): Promise<TrackAdditionSummary> {
  const parsed = sessionTracksInputSchema.safeParse(input);
  if (!parsed.success) throw new CollectionsError("INVALID_INPUT", z.prettifyError(parsed.error));
  const { trackIds, onExisting } = parsed.data;
  return asCollectionsError(async () => {
    const { assembly } = await sessions.load(sessionId);
    const tracks = await collections.resolveTracks(assembly, [...new Set(trackIds)]);
    const outcome = await sessions.mutate(sessionId, ({ name, snapshot }) => {
      const planned = planTrackAdditions(snapshot.tracks, tracks, onExisting);
      if (!planned.ok) return planned;
      const { tracks: next, added, skipped, replaced } = planned;
      return {
        ok: true,
        name,
        snapshot: { ...snapshot, tracks: next },
        value: { added, skipped, replaced },
      };
    });
    if (!outcome.ok) throw new CollectionsError("LIMIT", outcome.error);
    return outcome.value;
  });
}

/**
 * Delete saved tracks: take them out of every collection, then out of every session that has
 * them, which open tabs show. Returns the IDs deleted and the sessions changed.
 */
export async function deleteSavedTracks(
  { collections, sessions }: CollectionSessions,
  input: { ids: string[] },
): Promise<{ ids: string[]; sessionIds: string[] }> {
  const { ids } = deleteTracksInputSchema.parse(input);
  const deleted = await collections.deleteTracks({ ids });
  if (deleted.length === 0) return { ids: deleted, sessionIds: [] };
  const changed = await Promise.all(
    (await sessions.containing(deleted)).map(async (sessionId) => {
      try {
        const outcome = await sessions.mutate(sessionId, ({ name, snapshot }) => {
          const next = withoutTracks(snapshot, deleted);
          if (!next) return { ok: false, code: "UNCHANGED", error: "No deleted tracks" };
          return { ok: true, name, snapshot: { ...snapshot, ...next }, value: undefined };
        });
        return outcome.ok ? sessionId : undefined;
      } catch (error) {
        // A session deleted meanwhile no longer holds the tracks.
        if (error instanceof SessionError && error.code === "NOT_FOUND") return undefined;
        throw error;
      }
    }),
  );
  return { ids: deleted, sessionIds: changed.filter((id) => id !== undefined) };
}

async function asCollectionsError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof SessionError) {
      if (error.code === "NOT_FOUND") throw new CollectionsError("NOT_FOUND", "Session not found");
      if (error.code === "UNAUTHENTICATED")
        throw new CollectionsError("UNAUTHENTICATED", error.message);
    }
    throw error;
  }
}
