// The words of a wait (EA15d, docs/plans/ea15d-waiting-screens.md, §3): a
// count, its unit and the time left, as every status line says them. The
// opening card, the pill at the bottom of the window and Settings' line for
// search by meaning each draw a status; none owns its own count or plural
// rules (the plan's decision 1). Digits take thousands separators and a
// plural agrees with its number (docs/voice-and-words.md, Mechanics).

import type { CountUnit } from '@aleph/shared'

/**
 * Each unit's singular. A count's unit is the thing its phase reads (the
 * plan's decision 2, `CountUnit`): files while the folder is read or
 * written, where the disk matters; nodes while they are settled or changed;
 * changes while another device's log is taken in.
 */
const ONE: Record<CountUnit, string> = { nodes: 'node', files: 'file', changes: 'change' }

/** A number as the copy writes it: digits with thousands separators. */
export function digits(n: number): string {
  return n.toLocaleString('en')
}

/** "1,200 nodes", "1 node". `written` writes the digits: a surface whose numbers follow the workspace's marks (a formula's) passes its own. */
export function amount(n: number, unit: CountUnit, written: (n: number) => string = digits): string {
  return n === 1 ? `1 ${ONE[unit]}` : `${written(n)} ${unit}`
}

/** "1,200 of 4,000 nodes": `done` never past `total`, the unit agreeing with the total. */
export function countWords(done: number, total: number, unit: CountUnit): string {
  return `${digits(Math.min(done, total))} of ${amount(total, unit)}`
}

/** About how long is left, in words: a minute, minutes, hours. */
export function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left'
  if (seconds < 90 * 60) return `about ${String(Math.round(seconds / 60))} minutes left`
  return `about ${String(Math.round(seconds / 3600))} hours left`
}

/** How long a wait has run, in place after its line: "20 s" under a minute, "1 min 20 s" after. */
export function secondsSoFar(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${String(seconds)} s`
  const rest = seconds % 60
  return rest === 0 ? `${String(Math.floor(seconds / 60))} min` : `${String(Math.floor(seconds / 60))} min ${String(rest)} s`
}
