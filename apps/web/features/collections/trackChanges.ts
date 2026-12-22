import type { TrackChange, TrackEntry } from "./schema";

type Fields = Record<string, unknown>;
type FieldChanges<Value = unknown> = { set?: Record<string, Value>; remove?: string[] };

/**
 * What turns one entry into another, field by field, or undefined when they're the same. A saved
 * edit carries only this, so it leaves alone what another tab or an agent changed meanwhile.
 */
export function trackChange(before: TrackEntry, after: TrackEntry): TrackChange | undefined {
  const base = fieldChanges(before.base, after.base)?.set;
  const config = fieldChanges(before.config, after.config);
  const metadata = fieldChanges(before.metadata, after.metadata);
  const change: TrackChange = {
    ...(before.type !== after.type && { type: after.type }),
    ...(base && { base }),
    ...(config && { config }),
    ...(metadata && { metadata }),
  };
  return Object.keys(change).length > 0 ? change : undefined;
}

/** The entry with a change made to it. An entry left without metadata fields has no metadata. */
export function applyTrackChange(entry: TrackEntry, change: TrackChange): TrackEntry {
  const { metadata: current, ...rest } = entry;
  const metadata = applyFields(current ?? {}, change.metadata);
  return {
    ...rest,
    type: change.type ?? entry.type,
    base: { ...entry.base, ...change.base },
    config: applyFields(entry.config, change.config),
    ...(Object.keys(metadata).length > 0 && { metadata }),
  };
}

/** One change that does what two do, the second after the first. */
export function mergeTrackChanges(first: TrackChange, second: TrackChange): TrackChange {
  const type = second.type ?? first.type;
  const base = first.base || second.base ? { ...first.base, ...second.base } : undefined;
  const config = mergeFields(first.config, second.config);
  const metadata = mergeFields(first.metadata, second.metadata);
  return {
    ...(type !== undefined && { type }),
    ...(base && { base }),
    ...(config && { config }),
    ...(metadata && { metadata }),
  };
}

function fieldChanges<Value>(
  before: Readonly<Record<string, Value>> = {},
  after: Readonly<Record<string, Value>> = {},
): FieldChanges<Value> | undefined {
  // JSON has no undefined, so a field cleared to it is a field removed.
  const held = (fields: Readonly<Record<string, Value>>, name: string) =>
    Object.hasOwn(fields, name) && fields[name] !== undefined;
  const set = Object.entries(after).filter(
    ([name, value]) =>
      value !== undefined && !(held(before, name) && sameJson(before[name], value)),
  );
  const remove = Object.keys(before).filter((name) => held(before, name) && !held(after, name));
  if (set.length === 0 && remove.length === 0) return undefined;
  return {
    ...(set.length > 0 && { set: Object.fromEntries(set) }),
    ...(remove.length > 0 && { remove }),
  };
}

function applyFields<Value>(
  fields: Readonly<Record<string, Value>>,
  { set = {}, remove = [] }: FieldChanges<Value> = {},
): Record<string, Value> {
  const removed = new Set(remove);
  return Object.fromEntries(
    Object.entries({ ...fields, ...set }).filter(([name]) => !removed.has(name)),
  );
}

function mergeFields<Value>(
  first: FieldChanges<Value> | undefined,
  second: FieldChanges<Value> | undefined,
): FieldChanges<Value> | undefined {
  if (!first || !second) return first ?? second;
  const set = applyFields(first.set ?? {}, second);
  const remove = [
    ...(first.remove ?? []).filter((name) => !Object.hasOwn(second.set ?? {}, name)),
    ...(second.remove ?? []),
  ];
  return {
    ...(Object.keys(set).length > 0 && { set }),
    ...(remove.length > 0 && { remove: [...new Set(remove)] }),
  };
}

/** Whether two JSON values are equal, whatever order objects list their fields in. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const fields = (value: object) =>
    Object.entries(value as Fields).filter(([, field]) => field !== undefined);
  const aFields = fields(a);
  return (
    aFields.length === fields(b).length &&
    aFields.every(([name, value]) => Object.hasOwn(b, name) && sameJson(value, (b as Fields)[name]))
  );
}
