// The system's word to the relay lines: a wake from sleep dials them, the
// network's return dials the ones that are down, and the system is asked about
// its network only while a line is down with a request waiting.

import { describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { LineWatch, NETWORK_ASK_MS, type WatchedLine } from './line-watch.js'

/** A line as the watch reads one, counting its wakes. */
const line = (state: { online: boolean; stranded: boolean }) => {
  const made = { ...state, wakes: 0, wake: () => void (made.wakes += 1) }
  return made satisfies WatchedLine
}

/** A watch over lines the test sets, a system it switches, and the waits it asked for. */
function watched(lines: WatchedLine[]) {
  const system = { up: true, asked: 0, woke: () => {} }
  const waits: Array<{ ms: number; then: () => void; cancelled: boolean }> = []
  const watch = new LineWatch(
    {
      onWake: (then) => {
        system.woke = then
      },
      online: () => {
        system.asked += 1
        return system.up
      },
    },
    () => lines,
    (ms, then) => {
      const wait = { ms, then, cancelled: false }
      waits.push(wait)
      return () => {
        wait.cancelled = true
      }
    },
  )
  const pass = (): void => {
    present(waits.at(-1)).then()
  }
  return { watch, system, waits, pass }
}

describe('a wake from sleep', () => {
  it('wakes every line, up or down, until the watch stops', () => {
    const up = line({ online: true, stranded: false })
    const down = line({ online: false, stranded: false })
    const { watch, system } = watched([up, down])
    system.woke()
    expect([up.wakes, down.wakes]).toEqual([1, 1])
    watch.stop()
    system.woke()
    expect([up.wakes, down.wakes]).toEqual([1, 1])
  })
})

describe('the network’s return', () => {
  it('wakes the lines that are down, once, asked every 5 s', () => {
    const up = line({ online: true, stranded: false })
    const waiting = line({ online: false, stranded: true })
    const idle = line({ online: false, stranded: false })
    const { watch, system, waits, pass } = watched([up, waiting, idle])
    expect(system.asked).toBe(0)
    system.up = false
    watch.stranded()
    // A second word while it asks already starts no second asking.
    watch.stranded()
    expect(waits.map((wait) => wait.ms)).toEqual([NETWORK_ASK_MS])
    pass()
    expect(waiting.wakes).toBe(0)
    system.up = true
    pass()
    expect([up.wakes, waiting.wakes, idle.wakes]).toEqual([0, 1, 1])
    // A network that stayed up is no news.
    pass()
    expect([waiting.wakes, idle.wakes]).toEqual([1, 1])
  })

  it('stops asking once no line has a request waiting, and at the watch’s stop', () => {
    const waiting = line({ online: false, stranded: true })
    const { watch, system, waits, pass } = watched([waiting])
    watch.stranded()
    waiting.stranded = false
    const asked = system.asked
    pass()
    expect(system.asked).toBe(asked)
    expect(waits).toHaveLength(1)
    waiting.stranded = true
    watch.stranded()
    expect(waits).toHaveLength(2)
    watch.stop()
    expect(present(waits.at(-1)).cancelled).toBe(true)
    watch.stranded()
    expect(waits).toHaveLength(2)
  })
})
