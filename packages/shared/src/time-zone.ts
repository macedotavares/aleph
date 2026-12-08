// A clock for a named zone (docs/plans/home-time-zone.md). The files write
// every time in the workspace's home zone, wherever the Mac is, and Aleph
// shows each in the Mac's. A zone is an IANA name (`Europe/Lisbon`). Its
// offset at an instant is read from `Intl` once per day and kept, so a time
// read or written in it costs about twice what `Date`'s own zone does. In
// the process's own zone, every time reads and writes exactly as `Date`
// reads and writes it (`time-zone.test.ts`).

/** A time on a zone's wall clock, to the minute. */
export interface WallTime {
  y: number
  /** 1–12. */
  m: number
  d: number
  h: number
  min: number
  /** 0 is Sunday. */
  dow: number
}

const DAY = 86_400_000

/** The zone this process runs in: the Mac's. */
export function hostTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** Whether `name` is a zone `Intl` knows. */
export function isTimeZone(name: unknown): name is string {
  if (typeof name !== 'string' || name.trim() === '') return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name })
    return true
  } catch {
    // why: Intl throws a RangeError for a zone it doesn't know, which is this function's question.
    return false
  }
}

/** `Date.UTC` for any year, the ones below 100 among them. */
function utc(y: number, mo: number, d: number, h: number, min: number, s = 0): number {
  const at = new Date(0)
  at.setUTCFullYear(y, mo, d)
  at.setUTCHours(h, min, s, 0)
  return at.getTime()
}

interface Clock {
  /** The zone's offset from UTC at `ms`, in milliseconds. */
  offset(ms: number): number
}

const clocks = new Map<string, Clock>()

function clockOf(zone: string): Clock {
  let clock = clocks.get(zone)
  if (clock === undefined) clocks.set(zone, (clock = makeClock(zone)))
  return clock
}

function makeClock(zone: string): Clock {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    era: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  })
  const exact = (ms: number): number => {
    let bc = false
    let y = 0, mo = 0, d = 0, h = 0, min = 0, s = 0
    for (const { type, value } of format.formatToParts(ms)) {
      if (type === 'era') bc = value.startsWith('B')
      else if (type === 'year') y = Number(value)
      else if (type === 'month') mo = Number(value)
      else if (type === 'day') d = Number(value)
      else if (type === 'hour') h = Number(value)
      else if (type === 'minute') min = Number(value)
      else if (type === 'second') s = Number(value)
    }
    return utc(bc ? 1 - y : y, mo - 1, d, h, min, s) - Math.floor(ms / 1000) * 1000
  }
  // A day's offset when it holds no change; null on a day the clocks change,
  // whose instants are each read exactly, and kept by the minute.
  const days = new Map<number, number | null>()
  const minutes = new Map<number, number>()
  return {
    offset(ms) {
      const day = Math.floor(ms / DAY)
      let o = days.get(day)
      if (o === undefined) {
        const start = exact(day * DAY)
        o = start === exact(day * DAY + DAY - 1) ? start : null
        days.set(day, o)
      }
      if (o !== null) return o
      const minute = Math.floor(ms / 60_000)
      let m = minutes.get(minute)
      if (m === undefined) minutes.set(minute, (m = exact(ms)))
      return m
    },
  }
}

/** The wall clock in `zone` at `ms`. */
export function wallTime(ms: number, zone: string): WallTime {
  const at = new Date(ms + clockOf(zone).offset(ms))
  return {
    y: at.getUTCFullYear(),
    m: at.getUTCMonth() + 1,
    d: at.getUTCDate(),
    h: at.getUTCHours(),
    min: at.getUTCMinutes(),
    dow: at.getUTCDay(),
  }
}

/**
 * The instant `zone`'s wall clock reads `y-m-d h:min`, as `new Date(y, m - 1,
 * d, h, min)` reads it in that zone: in the hour the clocks go back, which
 * the clock reads twice, the first; in the hour they skip, the time an hour
 * on. Overflowing fields roll over, as `Date`'s do.
 */
export function zonedInstant(y: number, m: number, d: number, h: number, min: number, zone: string): number {
  const wall = utc(y, m - 1, d, h, min)
  const clock = clockOf(zone)
  const before = clock.offset(wall - DAY)
  const after = clock.offset(wall + DAY)
  if (before === after) return wall - before
  const early = wall - before
  const late = wall - after
  const earlyHolds = clock.offset(early) === before
  const lateHolds = clock.offset(late) === after
  if (earlyHolds && lateHolds) return Math.min(early, late)
  if (earlyHolds) return early
  if (lateHolds) return late
  // A time the clock skips reads with the offset before the change.
  return early
}
