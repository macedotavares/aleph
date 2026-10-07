// What a walk's row and a page's Came by read (TR3, docs/plans/trails.md).

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "5 stops". */
export function stopCount(n: number): string {
  return count(n, 'stop', 'stops')
}

/** When a walk started: "10:42", or "Tue 6 Oct, 10:42" where walks of several days list together. */
export function walkTime(at: number, dated: boolean): string {
  const d = new Date(at)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return dated ? `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${time}` : time
}

/**
 * Came by's line, after its word: the trails kept from these walks by name,
 * then what stays unkept. One walk unkept reads by its stops, several by
 * their count; beside a kept one, the rest are "more".
 */
export function cameByParts(walks: ReadonlyArray<{ stops: number; kept: string | null }>): string[] {
  const kept = walks.flatMap(w => (w.kept === null ? [] : [w.kept]))
  const unkept = walks.filter(w => w.kept === null)
  if (kept.length === 0) {
    return [unkept.length === 1 ? stopCount(unkept[0]!.stops) : count(unkept.length, 'walk', 'walks')]
  }
  return unkept.length === 0 ? kept : [...kept, count(unkept.length, 'more walk', 'more walks')]
}
