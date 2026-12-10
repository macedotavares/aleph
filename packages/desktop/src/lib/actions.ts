// The actions the command palette lists (K1, docs/plans/command-palette.md),
// and the `/` menu in a row. Each part of the app that owns an action fills
// the list (`contexts/Actions.tsx`); the palette reads it when it opens.

import { isNearMatch, rankByWords, present } from '@aleph/shared'
import { IS_MAC } from './keys.js'

export type ActionGroup = 'Row' | 'Text' | 'Go to' | 'App' | 'Settings'

/**
 * The groups, in the order the palette lists them; Settings' switches,
 * choices and values last (`lib/settings-catalog.ts`).
 */
export const ACTION_GROUPS: readonly ActionGroup[] = ['Row', 'Text', 'Go to', 'App', 'Settings']

export interface PaletteAction {
  /** Stable: custom shortcuts (K2) rebind by it. */
  id: string
  name: string
  group: ActionGroup
  /** Its key, as `Mod+Shift+ArrowUp`, when it has one. */
  keys?: string | undefined
  run: () => void
  /** Found by what was typed may have meant (`matchActions`): under a label, never run by Enter alone. */
  near?: boolean
}

const GLYPHS: Record<string, string> = IS_MAC
  ? { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃', Enter: '↩', Backspace: '⌫', Tab: '⇥', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: '⎋', Space: 'Space', Home: '↖', End: '↘' }
  : { Mod: 'Ctrl+', Shift: '⇧', Alt: 'Alt+', Ctrl: 'Ctrl+', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Space: 'Space', Home: 'Home', End: 'End' }

/**
 * `Mod+Shift+ArrowUp` as the Mac writes it: `⇧⌘↑`, modifiers in Apple's
 * order; elsewhere `Ctrl+⇧↑`, Shift's ⇧ on every system (your word of
 * 2026-12-01: it is standard and short). A modifier alone, the one a click
 * takes, is its glyph, `⇧`, or its name, `Ctrl`.
 */
export function formatKeys(keys: string): string {
  const parts = keys.split('+')
  const key = present(parts.pop())
  // Apple's order on the Mac; Ctrl, Alt, Shift elsewhere.
  const order = IS_MAC ? ['Ctrl', 'Alt', 'Shift', 'Mod'] : ['Mod', 'Ctrl', 'Alt', 'Shift']
  const mods = order.filter((m) => parts.includes(m)).map((m) => present(GLYPHS[m])).join('')
  const glyph = GLYPHS[key] ?? key.toUpperCase()
  return mods + (order.includes(key) ? glyph.replace(/\+$/u, '') : glyph)
}

/**
 * A control's tooltip naming its key as this system writes it (the voice
 * guide's Keys): `Back (⌘[)` on the Mac, `Back (Ctrl+[)` elsewhere; the name
 * alone for an action left with no key.
 */
export function nameWithKeys(name: string, keys: string | undefined): string {
  return keys === undefined ? name : `${name} (${formatKeys(keys)})`
}

/**
 * `actions` that answer `query` by the search rule (S5,
 * docs/plans/s5-one-search.md): named exactly, named from it, the words in
 * order, every word, the list's order kept between equals. With `room`, a
 * typo's or an inside word's matches after, marked `near`: the palette lists
 * them under a label and Enter never runs one alone.
 */
export function matchActions(actions: readonly PaletteAction[], query: string, room = Infinity): PaletteAction[] {
  return rankByWords(actions, query, (a) => a.name, room).map(({ item, match }) =>
    match !== null && isNearMatch(match) ? { ...item, near: true } : item,
  )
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
  const key = present(parts.pop())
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
