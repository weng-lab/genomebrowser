import type { TrackPlace } from "./schema";

/**
 * `order`, a collection's track IDs, with those of `moving` it has put together at a place, in
 * the order `moving` names them. Before a track that is itself moving means before the next one
 * that isn't. Undefined when the track to go before isn't in the collection.
 */
export function placeTracks(
  order: readonly string[],
  moving: readonly string[],
  to: TrackPlace,
): string[] | undefined {
  const held = new Set(order);
  const placed = moving.filter((id) => held.has(id));
  const going = new Set(placed);
  const rest = order.filter((id) => !going.has(id));
  if (to === "start") return [...placed, ...rest];
  if (to === "end") return [...rest, ...placed];
  if (!held.has(to.before)) return undefined;
  const next = order.slice(order.indexOf(to.before)).find((id) => !going.has(id));
  return next === undefined
    ? [...rest, ...placed]
    : rest.toSpliced(rest.indexOf(next), 0, ...placed);
}
