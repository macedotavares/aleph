import { present } from '@aleph/shared'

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
  /** The property's definition, its heading's link or, in an older file, its `:PROPERTY:`; null for a key no definition names. */
  definition: string | null
  /** The value heading's title: its node's text where the holder writes the node in full, else its line. */
  title: string
  /** The node's `:ID:` where the holder writes it in full; null for a line. */
  id: string | null
}

const HEADING = /^(\*+) (.*)$/u
const PROPERTY_LINK = /^\[\[id:([^\]]+)\]\[(.*)\]\]$/u

/**
 * A property heading's name and definition, as either shape writes it: one
 * link to its definition, labelled with its name (docs/plans/leaner-files.md),
 * or its name with a `:PROPERTY:` drawer, as older files hold it.
 */
function propertyHeading(lines: readonly string[], at: number, title: string): { title: string; definition: string | null } {
  const link = PROPERTY_LINK.exec(title)
  if (link !== null) return { title: present(link[2]).replaceAll('\u200b', ''), definition: present(link[1]) }
  return { title, definition: drawerValue(lines, at, 'PROPERTY') }
}

/** The `:KEY:`'s value in the drawer right under the heading at `at`, or null. */
function drawerValue(lines: readonly string[], at: number, key: string): string | null {
  if (lines[at + 1] !== ':PROPERTIES:') return null
  for (let i = at + 2; i < lines.length && lines[i] !== ':END:'; i++) {
    if (present(lines[i]).startsWith(`:${key}: `)) return present(lines[i]).slice(key.length + 3)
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
    const m = HEADING.exec(present(lines[i]))
    if (m !== null) {
      level = present(m[1]).length
      start = i
      break
    }
  }
  const out: WrittenValue[] = []
  let outline = -1
  let property: { title: string; definition: string | null } | null = null
  for (let i = start + 1; i < lines.length; i++) {
    const m = HEADING.exec(present(lines[i]))
    if (m === null) continue
    const n = present(m[1]).length
    if (n <= level) break
    if (outline !== -1 && n <= outline) outline = -1
    if (outline === -1) {
      if (n === level + 1 && drawerValue(lines, i, 'KIND') === 'properties' && drawerValue(lines, i, 'ID') === null) outline = n
      continue
    }
    if (n === outline + 1) property = propertyHeading(lines, i, present(m[2]))
    else if (n === outline + 2 && property !== null) {
      out.push({ property: property.title, definition: property.definition, title: present(m[2]), id: drawerValue(lines, i, 'ID') })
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
    const m = HEADING.exec(present(lines[i]))
    if (m === null) continue
    const n = present(m[1]).length
    while (outlines.length > 0 && present(outlines[outlines.length - 1]) >= n) outlines.pop()
    const top = outlines[outlines.length - 1]
    if (top !== undefined && n === top + 1) current = propertyHeading(lines, i, present(m[2])).title
    else if (top !== undefined && n === top + 2) {
      if (current === property) out.push(present(m[2]))
    } else if (drawerValue(lines, i, 'KIND') === 'properties' && drawerValue(lines, i, 'ID') === null) outlines.push(n)
  }
  return out
}

/**
 * The labels the holders' lines give `node` for the property titled
 * `property`: a drawer's, `:key: [[id:…][label]]`, in a file not saved since
 * it was written so, and a Properties outline's line. The node's own
 * placement lines are none of them.
 */
export function holderLabels(text: string, property: string, node: string): string[] {
  const link = new RegExp(`^\\[\\[id:${node}\\]\\[([^\\]]*)\\]\\]$`, 'u')
  const lines = [...text.matchAll(new RegExp(`^:${property}\\+?: (.*)$`, 'gmu'))].map(m => present(m[1])).concat(writtenTitles(text, property))
  return lines.flatMap(line => {
    const label = link.exec(line)?.[1]
    return label === undefined ? [] : [label]
  })
}

/**
 * `holderId`'s values as lines, `property: title`, one per value in order,
 * from its Properties outline (`writtenValues`): what an e2e spec polls for.
 */
export function valueLines(text: string, holderId: string): string {
  return writtenValues(text, holderId).map(v => `${v.property}: ${v.title}\n`).join('')
}

/**
 * Every value of the property `property` in a text: a drawer line's, as a
 * file not saved since it was written so holds one, and each title in a
 * Properties outline (`writtenTitles`), in that order.
 */
export function propertyTexts(text: string, property: string): string[] {
  return [...text.matchAll(new RegExp(`^:${property}\\+?: (.*)$`, 'gmu'))].map(m => present(m[1])).concat(writtenTitles(text, property))
}

/**
 * `holderId`'s values as the links they name, `:property: [[id:…][label]]`,
 * one a line, from its Properties outline: a value written in full as its
 * node's id and title, a line as written. For a spec about which node a
 * value names and its label, whichever way the outline writes it.
 */
export function valueLinks(text: string, holderId: string): string {
  return writtenValues(text, holderId)
    .map(v => `:${v.property}: ${v.id === null ? v.title : `[[id:${v.id}][${v.title}]]`}\n`)
    .join('')
}
