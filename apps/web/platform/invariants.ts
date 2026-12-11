/**
 * Lookups whose result the surrounding state guarantees, such as an ID taken from the same state
 * a map was built from. They throw instead of handing back undefined when that guarantee breaks.
 */

/** `map`'s value for `key`, which the caller knows is present. */
export function existing<Key, Value>(map: ReadonlyMap<Key, Value>, key: Key): Value {
  return defined(map.get(key));
}

/** `value`, which the caller knows is not undefined. */
export function defined<Value>(value: Value | undefined): Value {
  if (value === undefined) {
    throw new Error("Expected a value that the surrounding state guarantees.");
  }
  return value;
}
