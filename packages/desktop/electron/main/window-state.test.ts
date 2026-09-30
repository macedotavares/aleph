import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { placeOnDisplays, readWindowState, writeWindowState } from './window-state.js'

const LAPTOP = { x: 0, y: 25, width: 1512, height: 919 }
const MONITOR = { x: 1512, y: -200, width: 2560, height: 1415 }

describe('placeOnDisplays', () => {
  it('opens where it was, on the display it was on', () => {
    expect(placeOnDisplays({ x: 100, y: 80, width: 1000, height: 700 }, [LAPTOP])).toEqual({ x: 100, y: 80, width: 1000, height: 700 })
    expect(placeOnDisplays({ x: 2000, y: 0, width: 1400, height: 900 }, [LAPTOP, MONITOR])).toEqual({ x: 2000, y: 0, width: 1400, height: 900 })
  })

  it('falls back when the display it was on is gone, or too little of it would show', () => {
    expect(placeOnDisplays({ x: 2000, y: 0, width: 1400, height: 900 }, [LAPTOP])).toBeNull()
    // Only 50px of the title strip on the laptop: not enough to grab.
    expect(placeOnDisplays({ x: 1462, y: 80, width: 800, height: 600 }, [LAPTOP])).toBeNull()
  })

  it('shrinks to the display it lands on', () => {
    expect(placeOnDisplays({ x: 10, y: 30, width: 2400, height: 1300 }, [LAPTOP])).toEqual({ x: 10, y: 30, width: 1512, height: 919 })
  })
})

describe('readWindowState and writeWindowState', () => {
  it('round-trip, and read nothing from a missing or broken file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-window-'))
    try {
      expect(readWindowState(dir)).toBeNull()
      writeWindowState(dir, { x: 1, y: 2, width: 900, height: 700, maximized: true })
      expect(readWindowState(dir)).toEqual({ x: 1, y: 2, width: 900, height: 700, maximized: true })
      writeFileSync(join(dir, 'window-state.json'), '{"x": "left"}')
      expect(readWindowState(dir)).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
