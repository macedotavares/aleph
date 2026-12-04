// A node's other names (docs/plans/other-names.md) as the index keeps them:
// `blocks.aliases`, a JSON array of strings, NULL for none.

/**
 * The names a node keeps, in order: trimmed, none empty, none equal to its
 * main name, no two alike.
 */
export function normalizeNames(names: readonly string[], mainName: string): string[] {
  const out: string[] = []
  for (const raw of names) {
    const name = raw.trim()
    if (name === '' || name === mainName || out.includes(name)) continue
    out.push(name)
  }
  return out
}

/** The column's value for `names`: NULL for none. */
export function namesColumn(names: readonly string[]): string | null {
  return names.length === 0 ? null : JSON.stringify(names)
}

/** The names a column holds. Anything but an array of strings reads as none. */
export function readNames(column: string | null | undefined): string[] {
  if (column === null || column === undefined || column === '') return []
  try {
    const parsed: unknown = JSON.parse(column)
    return Array.isArray(parsed) ? parsed.filter((n): n is string => typeof n === 'string') : []
  } catch {
    // why: a column that isn't JSON holds no names.
    return []
  }
}
