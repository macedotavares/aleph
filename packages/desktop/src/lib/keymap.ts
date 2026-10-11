// Custom shortcuts (K2, docs/plans/custom-shortcuts.md): the keys the person
// gave each action, over the catalog's defaults, and how a key press is
// read against them.
//
// Keys are written `Mod+Shift+K`: `Mod` is Cmd on the Mac and Ctrl
// elsewhere. A letter matches its key on the layout, or its place; a digit
// its place, since Shift changes what a digit types; a symbol (`[`, `.`)
// the character the layout produces, with or without Option, which is how
// a Portuguese layout types `[` (Option+8): Cmd+[ is Cmd+Option+8 there.

import { useSyncExternalStore } from 'react'
import type { Keymap } from '@aleph/shared'
import { getKeymap, onKeymapChanged, setKeymap } from './ipc.js'
import { IS_MAC, isModKey } from './keys.js'
import { ACTION_CATALOG, catalogAction } from './action-catalog.js'

let overrides: Keymap = {}
let version = 0
const listeners = new Set<() => void>()

function changed(next: Keymap): void {
  overrides = next
  version += 1
  for (const l of listeners) l()
}

let listening = false

/**
 * Read the person's keys from app data, once at start, and take the keys
 * set in another window as they change (2026-10-11: quick capture kept the
 * keys it opened with).
 */
export async function loadKeymap(): Promise<void> {
  if (!listening) {
    listening = true
    onKeymapChanged(changed)
  }
  changed(await getKeymap())
}

/** The keys the person changed. */
export function currentOverrides(): Keymap {
  return overrides
}

/**
 * Give `id` new keys (`null` for none), or its default back (`undefined`).
 * Keys another action has are taken from it: it has none until reset.
 * Returns the action that lost them.
 */
export function bindKeys(id: string, keys: string | null | undefined): string | null {
  const next: Keymap = { ...overrides }
  let took: string | null = null
  if (keys !== undefined && keys !== null) {
    for (const other of allIdsWithKeys(keys)) {
      if (other === id) continue
      next[other] = null
      took = other
    }
  }
  if (keys === undefined || keys === catalogAction(id)?.keys) delete next[id]
  else next[id] = keys
  changed(next)
  void setKeymap(next).catch((err: unknown) => console.error('keymap not saved', err))
  return took
}

/** Every action back to its default keys. */
export function resetKeymap(): void {
  changed({})
  void setKeymap({}).catch((err: unknown) => console.error('keymap not saved', err))
}

/** The keys `id` answers to now: the person's, else `fallback` or its default. */
export function effectiveKeys(id: string, fallback?: string): string | undefined {
  if (Object.hasOwn(overrides, id)) return overrides[id] ?? undefined
  return fallback ?? catalogAction(id)?.keys
}

function allIdsWithKeys(keys: string): string[] {
  const ids = new Set<string>()
  for (const [id, k] of Object.entries(overrides)) if (k !== null && sameKeys(k, keys)) ids.add(id)
  // A default the person hasn't changed counts too.
  return [...ids, ...defaultsWith(keys).filter((id) => !Object.hasOwn(overrides, id))]
}

function defaultsWith(keys: string): string[] {
  return ACTION_CATALOG.filter((a) => a.keys !== undefined && sameKeys(a.keys, keys)).map((a) => a.id)
}

/** Re-render on a change of keys. */
export function useKeymapVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
  )
}

// --- reading a key press --------------------------------------------------------

interface Parsed {
  mod: boolean
  ctrl: boolean
  alt: boolean
  shift: boolean
  key: string
}

function parse(keys: string): Parsed {
  const parts = keys.split('+')
  // `Mod++`: the key itself is a plus.
  const key = keys.endsWith('++') ? '+' : parts.pop()!
  return { mod: parts.includes('Mod'), ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift'), key }
}

const sameKeys = (a: string, b: string) => {
  const x = parse(a)
  const y = parse(b)
  return x.mod === y.mod && x.ctrl === y.ctrl && x.alt === y.alt && x.shift === y.shift && x.key.toLowerCase() === y.key.toLowerCase()
}

const NAMED = new Set(['Enter', 'Tab', 'Backspace', 'Delete', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Space'])
const isLetter = (k: string) => /^[a-z]$/i.test(k)
const isDigit = (k: string) => /^\d$/.test(k)
const isNamed = (k: string) => NAMED.has(k) || /^F\d{1,2}$/.test(k)

/** Whether the press `e` is `keys`. */
export function eventMatches(keys: string, e: KeyboardEvent): boolean {
  const k = parse(keys)
  if (isModKey(e) !== k.mod) return false
  if (IS_MAC && e.ctrlKey !== k.ctrl) return false
  if (isLetter(k.key)) {
    const L = k.key.toUpperCase()
    if (e.code !== `Key${L}` && e.key.toUpperCase() !== L) return false
    return e.shiftKey === k.shift && e.altKey === k.alt
  }
  if (isDigit(k.key)) return e.code === `Digit${k.key}` && e.shiftKey === k.shift && e.altKey === k.alt
  // Space by its place: Option+Space types a no-break space on the Mac.
  if (k.key === 'Space') return e.code === 'Space' && e.shiftKey === k.shift && e.altKey === k.alt
  if (isNamed(k.key)) return e.key === k.key && e.shiftKey === k.shift && e.altKey === k.alt
  // A symbol: the character the layout gave, Option or not when the keys
  // name none, since a layout may need it to type the symbol at all.
  if (e.key !== k.key) return false
  return k.alt ? e.altKey : true
}

/**
 * The keys a press makes, to record them, or null for a press that can't be
 * a shortcut: a modifier alone, or a character with no Cmd, Ctrl or Option,
 * which is typing.
 */
export function keysOf(e: KeyboardEvent): string | null {
  if (['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Fn'].includes(e.key)) return null
  const mod = isModKey(e)
  const ctrl = IS_MAC && e.ctrlKey
  let key: string
  let symbol = false
  if (/^Key[A-Z]$/.test(e.code) && (e.altKey || !isLetter(e.key))) key = e.code.slice(3)
  // Option+Space types a no-break space on the Mac: the key is still Space.
  else if (e.code === 'Space') key = 'Space'
  else if (e.altKey && e.key.length === 1 && !/^[a-z0-9]$/i.test(e.key)) {
    // A symbol Option made, as a Portuguese layout makes `[` from Option+8.
    key = e.key
    symbol = true
  } else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5)
  else if (e.key === ' ') key = 'Space'
  else if (e.key.length === 1) {
    key = isLetter(e.key) ? e.key.toUpperCase() : e.key
    symbol = !isLetter(e.key)
  } else key = e.key
  if (!isNamed(key) && !mod && !ctrl && !e.altKey) return null
  const parts: string[] = []
  if (ctrl) parts.push('Ctrl')
  // A symbol keeps the character Option made, and drops Option.
  if (e.altKey && !symbol) parts.push('Alt')
  if (e.shiftKey && !symbol) parts.push('Shift')
  if (mod) parts.push('Mod')
  return [...parts, key].join('+')
}

/** While Settings › Shortcuts records keys, no shortcut runs. */
let recording = false
export function setRecordingKeys(on: boolean): void {
  recording = on
}
export function isRecordingKeys(): boolean {
  return recording
}
