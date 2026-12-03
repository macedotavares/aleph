import { afterEach, describe, expect, it } from 'vitest'
import { hostTimeZone, isTimeZone, wallTime, zonedInstant } from './time-zone.js'

// Lisbon and Cape Verde (the trip of 2026-11-04), New York, Lord Howe (a
// half-hour change), Kathmandu (+5:45), São Paulo (summer time until 2019)
// and Apia (which skipped 30 December 2011).
const ZONES = [
  'Europe/Lisbon',
  'Atlantic/Cape_Verde',
  'America/New_York',
  'Australia/Lord_Howe',
  'Asia/Kathmandu',
  'America/Sao_Paulo',
  'Pacific/Apia',
]

const HOUR = 3_600_000
const MINUTE = 60_000
const FROM = Date.UTC(2000, 0, 1)
const TO = Date.UTC(2035, 0, 1)

const was = process.env['TZ']
afterEach(() => {
  if (was === undefined) delete process.env['TZ']
  else process.env['TZ'] = was
})

/**
 * The process's clock set to `zone`, and checked to have moved: Date's wall time at an instant is the zone's as Intl
 * reads it, apart from Date. A run that leaves the clock alone when TZ changes (a worker thread reads TZ once) fails
 * here, before a case compares the code with a Date still on the computer's zone (S13, docs/test-audit.md).
 */
function moveClockTo(zone: string): void {
  process.env['TZ'] = zone
  const at = Date.UTC(2026, 0, 15, 12, 30)
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  expect(new Date(at).getHours() * 60 + new Date(at).getMinutes()).toBe(part('hour') * 60 + part('minute'))
}

/** The instants, a minute apart, around each change of the process's zone's offset. */
function aroundChanges(): number[] {
  const out: number[] = []
  let last = new Date(FROM).getTimezoneOffset()
  for (let t = FROM; t < TO; t += HOUR) {
    const o = new Date(t).getTimezoneOffset()
    if (o !== last) for (let m = t - 4 * HOUR; m < t + 4 * HOUR; m += MINUTE) out.push(m)
    last = o
  }
  return out
}

/** A few thousand instants spread from 1970 to 2100, a seeded walk. */
function spread(): number[] {
  const out: number[] = []
  let x = 7
  for (let i = 0; i < 3000; i++) {
    x = (x * 48271) % 2147483647
    out.push(Math.floor((x / 2147483647) * Date.UTC(2100, 0, 1) / MINUTE) * MINUTE)
  }
  return out
}

describe('a zone that is the process\'s own', () => {
  for (const zone of ZONES) {
    it(`reads and writes ${zone} as Date does`, () => {
      moveClockTo(zone)
      expect(hostTimeZone()).toBe(new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone)
      const instants = [...aroundChanges(), ...spread()]
      // Kathmandu's clock last changed in 1986.
      expect(instants.length).toBeGreaterThanOrEqual(3000)
      for (const ms of instants) {
        const at = new Date(ms)
        const wall = wallTime(ms, zone)
        expect(wall, `${zone} at ${at.toISOString()}`).toEqual({
          y: at.getFullYear(),
          m: at.getMonth() + 1,
          d: at.getDate(),
          h: at.getHours(),
          min: at.getMinutes(),
          dow: at.getDay(),
        })
        // Every wall time near a change, the skipped and the doubled among
        // them, read back as Date reads it.
        const back = new Date(wall.y, wall.m - 1, wall.d, wall.h, wall.min).getTime()
        expect(zonedInstant(wall.y, wall.m, wall.d, wall.h, wall.min, zone), `${zone} ${JSON.stringify(wall)}`).toBe(back)
        const skipped = new Date(wall.y, wall.m - 1, wall.d, wall.h + 1, wall.min).getTime()
        expect(zonedInstant(wall.y, wall.m, wall.d, wall.h + 1, wall.min, zone)).toBe(skipped)
      }
    })
  }
})

describe('a zone that is not the process\'s', () => {
  it('reads back the moment it wrote, wherever the process runs', () => {
    moveClockTo('Atlantic/Cape_Verde')
    for (const zone of ZONES) {
      for (const ms of spread()) {
        const w = wallTime(ms, zone)
        const back = zonedInstant(w.y, w.m, w.d, w.h, w.min, zone)
        // The hour a clock goes back reads as its first pass.
        expect(back === ms || back === ms - HOUR || back === ms - HOUR / 2, `${zone} ${new Date(ms).toISOString()}`).toBe(true)
      }
    }
  })

  it('writes a September meeting at 10:00 in Lisbon as 10:00, in Cape Verde', () => {
    moveClockTo('Atlantic/Cape_Verde')
    const meeting = Date.UTC(2026, 8, 15, 9, 0)
    expect(wallTime(meeting, 'Europe/Lisbon')).toMatchObject({ y: 2026, m: 9, d: 15, h: 10, min: 0 })
    expect(new Date(meeting).getHours()).toBe(8)
    expect(zonedInstant(2026, 9, 15, 10, 0, 'Europe/Lisbon')).toBe(meeting)
  })
})

describe('isTimeZone', () => {
  it('knows IANA names and nothing else', () => {
    expect(isTimeZone('Europe/Lisbon')).toBe(true)
    expect(isTimeZone('UTC')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone('')).toBe(false)
    expect(isTimeZone(3)).toBe(false)
  })
})
