// The window's size and place, kept across launches (TASKS.md, App &
// settings: it opened at 1200 × 800 every time). Held in `window-state.json`
// beside `config.json` in the app's data directory, a local convenience like
// the recents list. Pure apart from the file, so the rules are testable
// without Electron.

import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowState extends Rect {
  /** Maximized when it closed; the rect is then the size it restores to. */
  maximized: boolean
}

export const DEFAULT_WINDOW_SIZE = { width: 1200, height: 800 } as const

const FILE = 'window-state.json'

/** The height of the strip a window is dragged by, which must stay reachable. */
const TITLE_STRIP = 40
/** How much of that strip has to be on a display: enough to grab. */
const MIN_VISIBLE = { width: 100, height: 20 } as const

function isRectOfNumbers(v: Record<string, unknown>): boolean {
  return ['x', 'y', 'width', 'height'].every(k => typeof v[k] === 'number' && Number.isFinite(v[k]))
}

/** The saved state, or null when there is none or it doesn't parse. */
export function readWindowState(dir: string): WindowState | null {
  try {
    const raw = JSON.parse(readFileSync(path.join(dir, FILE), 'utf8')) as Record<string, unknown>
    if (!isRectOfNumbers(raw)) return null
    const s = raw as unknown as Rect & { maximized?: unknown }
    if (s.width <= 0 || s.height <= 0) return null
    return { x: s.x, y: s.y, width: s.width, height: s.height, maximized: s.maximized === true }
  } catch {
    // why: no state to read opens the window at its default place.
    return null
  }
}

/** Write the state, through a temp file so a crash mid-write leaves the old one. */
export function writeWindowState(dir: string, state: WindowState): void {
  const target = path.join(dir, FILE)
  const tmp = `${target}.tmp`
  try {
    writeFileSync(tmp, JSON.stringify(state), 'utf8')
    renameSync(tmp, target)
  } catch {
    // why: a window that can't remember its place still opens; nothing to report.
  }
}

function overlap(a: Rect, b: Rect): { width: number; height: number } {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  }
}

/**
 * Where to open the window: the saved rect when its title strip is on one of
 * the displays' work areas (a display unplugged since would leave it out of
 * reach), no larger than that display's work area. Null opens it at the
 * default size, placed by the system.
 */
export function placeOnDisplays(saved: Rect, workAreas: readonly Rect[]): Rect | null {
  const strip = { x: saved.x, y: saved.y, width: saved.width, height: TITLE_STRIP }
  for (const area of workAreas) {
    const o = overlap(strip, area)
    if (o.width >= MIN_VISIBLE.width && o.height >= MIN_VISIBLE.height) {
      return {
        x: saved.x,
        y: saved.y,
        width: Math.min(saved.width, area.width),
        height: Math.min(saved.height, area.height),
      }
    }
  }
  return null
}
