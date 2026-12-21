// Counts kept in maps, by key and by key and member, each dropped at zero:
// what the writer's model counts links and values with (split from
// `./serialize-data.ts`).

/** Add `delta` to a count, dropping it at zero. True when it crossed zero. */
export function bump(counts: Map<string, number>, key: string, delta: number): boolean {
  const before = counts.get(key) ?? 0
  const after = before + delta
  if (after === 0) counts.delete(key)
  else counts.set(key, after)
  return (before === 0) !== (after === 0)
}

export function bumpPair(pairs: Map<string, Map<string, number>>, key: string, member: string, delta: number): void {
  let inner = pairs.get(key)
  if (inner === undefined) {
    if (delta < 0) return
    inner = new Map()
    pairs.set(key, inner)
  }
  bump(inner, member, delta)
  if (inner.size === 0) pairs.delete(key)
}
