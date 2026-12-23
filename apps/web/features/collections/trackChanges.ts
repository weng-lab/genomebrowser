import type { TrackChange, TrackEntry } from "./schema";

type Fields = Record<string, unknown>;
type FieldChanges<Value = unknown> = {
  set?: Record<string, Value>;
  remove?: string[];
  /** Changes within groups of settings, by the group's name. */
  groups?: Record<string, FieldChanges<Value>>;
};

/**
 * Settings that hold others, each of which a form edits on its own but sends with the rest of
 * its group. Other objects, such as a y-axis range, are one setting. MethylC's `urls` holds a
 * group of files for each strand.
 */
export const settingGroups: ReadonlySet<string> = new Set([
  "alignments",
  "colors",
  "coverage",
  "filters",
  "junctions",
  "minusStrand",
  "plusStrand",
  "sources",
  "strandColors",
  "urls",
]);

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
  const changed = Object.entries(after).filter(
    ([name, value]) =>
      value !== undefined && !(held(before, name) && sameJson(before[name], value)),
  );
  const within = ([name, value]: [string, Value]) =>
    settingGroups.has(name) && isRecord(before[name]) && isRecord(value);
  const set = changed.filter((field) => !within(field));
  const groups = changed
    .filter(within)
    .map(([name, value]) => [name, fieldChanges(asRecord(before[name]), asRecord(value))!]);
  const remove = Object.keys(before).filter((name) => held(before, name) && !held(after, name));
  if (changed.length === 0 && remove.length === 0) return undefined;
  return {
    ...(set.length > 0 && { set: Object.fromEntries(set) }),
    ...(remove.length > 0 && { remove }),
    ...(groups.length > 0 && { groups: Object.fromEntries(groups) }),
  };
}

const isRecord = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A group's settings, or none when the track no longer has the group. */
const asRecord = <Value>(value: Value | undefined) =>
  (isRecord(value) ? value : {}) as Readonly<Record<string, Value>>;

function applyFields<Value>(
  fields: Readonly<Record<string, Value>>,
  { set = {}, remove = [], groups = {} }: FieldChanges<Value> = {},
): Record<string, Value> {
  const removed = new Set(remove);
  return Object.fromEntries([
    ...Object.entries({ ...fields, ...set }).filter(([name]) => !removed.has(name)),
    ...Object.entries(groups).map(([name, changes]): [string, Value] => [
      name,
      applyFields(asRecord(fields[name]), changes) as Value,
    ]),
  ]);
}

function mergeFields<Value>(
  first: FieldChanges<Value> | undefined,
  second: FieldChanges<Value> | undefined,
): FieldChanges<Value> | undefined {
  if (!first || !second) return first ?? second;
  // A group the first change set or removed whole is set whole, with the second's changes made.
  const whole = new Set([...Object.keys(first.set ?? {}), ...(first.remove ?? [])]);
  const replaced = new Set([...Object.keys(second.set ?? {}), ...(second.remove ?? [])]);
  const changed = Object.entries(second.groups ?? {});
  const set = applyFields(first.set ?? {}, {
    ...second,
    groups: Object.fromEntries(changed.filter(([name]) => whole.has(name))),
  });
  const remove = [
    ...(first.remove ?? []).filter((name) => !Object.hasOwn(set, name)),
    ...(second.remove ?? []),
  ];
  const groups = Object.fromEntries([
    ...Object.entries(first.groups ?? {}).filter(([name]) => !replaced.has(name)),
    ...changed
      .filter(([name]) => !whole.has(name))
      .map(([name, changes]) => [name, mergeFields(first.groups?.[name], changes)!] as const),
  ]);
  return {
    ...(Object.keys(set).length > 0 && { set }),
    ...(remove.length > 0 && { remove: [...new Set(remove)] }),
    ...(Object.keys(groups).length > 0 && { groups }),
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
