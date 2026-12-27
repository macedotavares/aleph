// The two line readers a heading-by-heading scan of an Org text shares: a
// heading's level, and the `:ID:` in the drawer that opens its body
// (`sections.ts`, `merge.ts`, `version-page.ts`).

export const DRAWER_ID = /^\s*:ID:\s+(\S+)\s*$/iu
export const PLANNING = /^(CLOSED|SCHEDULED|DEADLINE): /u

/** A heading's level, or 0 for a line that isn't one. */
export function headingLevel(line: string): number {
  if (line.charCodeAt(0) !== 42 /* * */) return 0
  let n = 0
  while (line.charCodeAt(n) === 42) n++
  return n === line.length || line.charCodeAt(n) === 32 ? n : 0
}

/** The `:ID:` in the drawer that opens a heading's body at `from`, if any. */
export function drawerId(lines: readonly string[], from: number): string | null {
  let i = from
  if (i < lines.length && PLANNING.test((lines[i] ?? '').trimStart())) i++
  if (i >= lines.length || (lines[i] ?? '').trim() !== ':PROPERTIES:') return null
  for (i++; i < lines.length; i++) {
    const t = lines[i] ?? ''
    if (t.trim() === ':END:' || headingLevel(t) > 0) return null
    const m = DRAWER_ID.exec(t)
    if (m) return m[1] ?? null
  }
  return null
}
