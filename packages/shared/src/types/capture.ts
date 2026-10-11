import type { BlockWithPlacement } from './block.js'

/**
 * Quick capture (W2, docs/plans/tabs-and-windows.md): a global key opens a
 * small window holding one real row, made at the end of today's day node.
 */

/** The action Settings › Shortcuts lists the global key under. */
export const QUICK_CAPTURE_ACTION = 'app.quick-capture'

/** Its keys until the person gives it others: Ctrl+Option+Space. */
export const QUICK_CAPTURE_KEYS = 'Ctrl+Alt+Space'

/** The capture box's width (design-system D74). */
export const CAPTURE_BOX_WIDTH = 600

/**
 * The clear room the window keeps around the box for its shadow, which the
 * page draws: macOS's own shadow for a see-through window traced the box and
 * its menus with a hard dark rim.
 */
export const CAPTURE_SHADOW_ROOM = 32

/** The row a capture made, and the day it lands in. */
export interface CaptureRow {
  item: BlockWithPlacement
  dayId: string
  monthId: string
}

/** Whether the main process holds the global key: `keys` null when there are none. */
export interface CaptureKeyStatus {
  keys: string | null
  registered: boolean
}

const NAMED: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  '+': 'Plus',
}

const SYMBOLS = new Set([')', '!', '@', '#', '$', '%', '^', '&', '*', '(', ':', ';', '<', '=', '>', '?', '_', '-', '.', ',', '/', '~', '`', '{', ']', '[', '|', '\\', '}', '"', "'"])

/**
 * The Electron accelerator for keys written as the keymap writes them
 * (`Ctrl+Alt+Space`), or null for keys that can't be a global key: one
 * with no Cmd, Ctrl or Option (bar an F key) would take a key every app
 * types, and a character the layout makes with Option has no key of its
 * own to register.
 */
export function acceleratorOf(keys: string): string | null {
  const parts = keys.split('+')
  const key = keys.endsWith('++') ? '+' : parts.pop()!
  if (keys.endsWith('++')) parts.splice(parts.length - 2, 2)
  const mods: string[] = []
  if (parts.includes('Mod')) mods.push('CommandOrControl')
  if (parts.includes('Ctrl')) mods.push('Control')
  if (parts.includes('Alt')) mods.push('Alt')
  if (parts.includes('Shift')) mods.push('Shift')
  const isF = /^F([1-9]|1\d|2[0-4])$/.test(key)
  if (!isF && !mods.some((m) => m !== 'Shift')) return null
  let name: string
  if (/^[a-z]$/i.test(key)) name = key.toUpperCase()
  else if (/^\d$/.test(key) || isF) name = key
  else if (NAMED[key] !== undefined) name = NAMED[key]
  else if (SYMBOLS.has(key)) name = key
  else return null
  return [...mods, name].join('+')
}
