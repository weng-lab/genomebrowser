/** Largest accepted session payload, in bytes. */
export const maxSessionBytes = 1_000_000;

/** The most tracks a session holds. An addition that does not fit is refused whole. */
export const maxSessionTracks = 50;

/**
 * Why a session holding `count` tracks can't take `adding` more, or undefined when they fit. Every
 * way of adding tracks refuses with it.
 */
export function trackLimitError(count: number, adding: number): string | undefined {
  if (count + adding <= maxSessionTracks) return undefined;
  const room = Math.max(0, maxSessionTracks - count);
  return `A session holds at most ${maxSessionTracks} tracks. This one has ${count}, which leaves room for ${room}, not ${adding}. No tracks were added.`;
}
