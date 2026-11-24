// Reading the org file Aleph writes, in tests. Pure, so both the main
// process's unit tests and the e2e specs (which can't load SQLite's native
// module) import it.
//
// Every row carries a property drawer (docs/plans/row-ids-and-times.md), so a
// test about the outline's shape (order, notes, planning lines) compares the
// text with the property drawers taken out. Other drawers, a LOGBOOK say,
// stay: they are the user's text.

export function withoutPropertyDrawers(text: string): string {
  return text.replace(/^:PROPERTIES:\n(?:.*\n)*?:END:\n/gmu, '')
}

/** A value as its holder's Properties outline writes it (docs/plans/fields-as-rows.md). */
export interface WrittenValue {
  /** Its property heading's title. */
  property: string
  /** The property's definition, its heading's `:PROPERTY:`; null for a key no definition names. */
  definition: string | null
  /** The value heading's title: its node's text where the holder writes the node in full, else its line. */
  title: string
  /** The node's `:ID:` where the holder writes it in full; null for a line. */
  id: string | null
}

const HEADING = /^(\*+) (.*)$/u

/** The `:KEY:`'s value in the drawer right under the heading at `at`, or null. */
function drawerValue(lines: readonly string[], at: number, key: string): string | null {
  if (lines[at + 1] !== ':PROPERTIES:') return null
  for (let i = at + 2; i < lines.length && lines[i] !== ':END:'; i++) {
    if (lines[i]!.startsWith(`:${key}: `)) return lines[i]!.slice(key.length + 3)
  }
  return null
}

/**
 * `holderId`'s values in a text Aleph wrote, read from its Properties
 * outline, in order: [] when it writes none. The holder is the heading whose
 * drawer holds its `:ID:`, or a file's node, whose drawer is the file's top.
 */
export function writtenValues(text: string, holderId: string): WrittenValue[] {
  const lines = text.split('\n')
  const idAt = lines.indexOf(`:ID: ${holderId}`)
  if (idAt === -1) return []
  let level = 0
  let start = 0
  for (let i = idAt; i >= 0; i--) {
    const m = HEADING.exec(lines[i]!)
    if (m !== null) {
      level = m[1]!.length
      start = i
      break
    }
  }
  const out: WrittenValue[] = []
  let outline = -1
  let property: { title: string; definition: string | null } | null = null
  for (let i = start + 1; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]!)
    if (m === null) continue
    const n = m[1]!.length
    if (n <= level) break
    if (outline !== -1 && n <= outline) outline = -1
    if (outline === -1) {
      if (n === level + 1 && drawerValue(lines, i, 'KIND') === 'properties' && drawerValue(lines, i, 'ID') === null) outline = n
      continue
    }
    if (n === outline + 1) property = { title: m[2]!, definition: drawerValue(lines, i, 'PROPERTY') }
    else if (n === outline + 2 && property !== null) {
      out.push({ property: property.title, definition: property.definition, title: m[2]!, id: drawerValue(lines, i, 'ID') })
    }
  }
  return out
}

/** The titles of every value of the property titled `property`, in every Properties outline of a text Aleph wrote, in its order. */
export function writtenTitles(text: string, property: string): string[] {
  const lines = text.split('\n')
  const out: string[] = []
  /** The levels of the Properties nodes the read stands in, innermost last. */
  const outlines: number[] = []
  let current: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]!)
    if (m === null) continue
    const n = m[1]!.length
    while (outlines.length > 0 && outlines[outlines.length - 1]! >= n) outlines.pop()
    const top = outlines[outlines.length - 1]
    if (top !== undefined && n === top + 1) current = m[2]!
    else if (top !== undefined && n === top + 2) {
      if (current === property) out.push(m[2]!)
    } else if (drawerValue(lines, i, 'KIND') === 'properties' && drawerValue(lines, i, 'ID') === null) outlines.push(n)
  }
  return out
}
