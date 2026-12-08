// A map from a key to a set of values, grown one value at a time: the files
// a reload asks headings of, the trail graph's neighbours.

/** `value` added to the set under `key` in `map`, the set made when the key has none. */
export function addToSet<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key)
  if (set === undefined) map.set(key, new Set([value]))
  else set.add(value)
}
