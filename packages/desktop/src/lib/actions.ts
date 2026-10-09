// The actions the command palette lists (K1, docs/plans/command-palette.md),
// and the `/` menu in a row. Each part of the app that owns an action fills
// the list (`contexts/Actions.tsx`); the palette reads it when it opens.

import { IS_MAC } from './keys.js'

export type ActionGroup = 'Row' | 'Text' | 'Go to' | 'App'

/** The groups, in the order the palette lists them. */
export const ACTION_GROUPS: readonly ActionGroup[] = ['Row', 'Text', 'Go to', 'App']

export interface PaletteAction {
  /** Stable: custom shortcuts (K2) rebind by it. */
  id: string
  name: string
  group: ActionGroup
  /** Its key, as `Mod+Shift+ArrowUp`, when it has one. */
  keys?: string | undefined
  run: () => void
}

const GLYPHS: Record<string, string> = IS_MAC
  ? { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃', Enter: '↩', Backspace: '⌫', Tab: '⇥', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: '⎋', Space: 'Space' }
  : { Mod: 'Ctrl+', Shift: 'Shift+', Alt: 'Alt+', Ctrl: 'Ctrl+', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Space: 'Space' }

/** `Mod+Shift+ArrowUp` as the Mac writes it: `⇧⌘↑`, modifiers in Apple's order. */
export function formatKeys(keys: string): string {
  const parts = keys.split('+')
  const key = parts.pop()!
  // Apple's order on the Mac; Ctrl, Alt, Shift elsewhere.
  const order = IS_MAC ? ['Ctrl', 'Alt', 'Shift', 'Mod'] : ['Mod', 'Ctrl', 'Alt', 'Shift']
  const mods = order.filter((m) => parts.includes(m)).map((m) => GLYPHS[m]!).join('')
  return mods + (GLYPHS[key] ?? key.toUpperCase())
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * How well `name` answers `query`, or null when it doesn't: a name that
 * starts with the query, then one where every word of the query starts a
 * word of it, then one that holds the query.
 */
export function matchScore(name: string, query: string): number | null {
  const q = query.trim().toLowerCase()
  if (q === '') return 0
  const n = name.toLowerCase()
  if (n.startsWith(q)) return 3
  const nameWords = words(name)
  if (words(q).every((w) => nameWords.some((x) => x.startsWith(w)))) return 2
  if (n.includes(q)) return 1
  return null
}

/** `actions` that answer `query`, best first, the list's order kept between equals. */
export function matchActions(actions: readonly PaletteAction[], query: string): PaletteAction[] {
  return actions
    .map((a, i) => ({ a, i, score: matchScore(a.name, query) }))
    .filter((x): x is { a: PaletteAction; i: number; score: number } => x.score !== null)
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .map((x) => x.a)
}

const CODES: Record<string, string> = {
  '[': 'BracketLeft', ']': 'BracketRight', '.': 'Period', ',': 'Comma', '/': 'Slash',
}

/**
 * Press `keys` on `target`, as the keyboard would: an action that has a key
 * runs as the key does, through the handler that owns it.
 */
export function pressKeys(target: EventTarget, keys: string): void {
  const parts = keys.split('+')
  const key = parts.pop()!
  const mod = parts.includes('Mod')
  const shift = parts.includes('Shift')
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : CODES[key] ?? key
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: key.length === 1 && shift ? key.toUpperCase() : key,
      code,
      metaKey: IS_MAC && mod,
      ctrlKey: (!IS_MAC && mod) || parts.includes('Ctrl'),
      shiftKey: shift,
      altKey: parts.includes('Alt'),
      bubbles: true,
      cancelable: true,
    }),
  )
}
