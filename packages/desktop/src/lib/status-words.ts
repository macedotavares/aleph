// The words of a wait (EA15d, docs/plans/ea15d-waiting-screens.md, §3): a
// count, its unit and the time left, as every status line says them. The
// opening card, the pill at the bottom of the window and Settings' line for
// search by meaning each draw a status; none owns its own count or plural
// rules (the plan's decision 1). Digits take thousands separators and a
// plural agrees with its number (docs/voice-and-words.md, Mechanics).

/**
 * What a count counts: the thing its phase reads (the plan's decision 2).
 * Files while the folder is read or written, where the disk matters; nodes
 * while they are settled or changed; changes while another device's log is
 * taken in.
 */
export type StatusUnit = 'nodes' | 'files' | 'changes'

const ONE: Record<StatusUnit, string> = { nodes: 'node', files: 'file', changes: 'change' }

/** A number as the copy writes it: digits with thousands separators. */
export function digits(n: number): string {
  return n.toLocaleString('en')
}

/** "1,200 nodes", "1 node". */
export function amount(n: number, unit: StatusUnit): string {
  return n === 1 ? `1 ${ONE[unit]}` : `${digits(n)} ${unit}`
}

/** "1,200 of 4,000 nodes": `done` never past `total`, the unit agreeing with the total. */
export function countWords(done: number, total: number, unit: StatusUnit): string {
  return `${digits(Math.min(done, total))} of ${amount(total, unit)}`
}

/** About how long is left, in words: a minute, minutes, hours. */
export function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left'
  if (seconds < 90 * 60) return `about ${String(Math.round(seconds / 60))} minutes left`
  return `about ${String(Math.round(seconds / 3600))} hours left`
}
