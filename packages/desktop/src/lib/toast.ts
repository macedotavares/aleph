// The toast (LR1, docs/plans/live-reload.md; design-system D103): one quiet
// line at the bottom of the window, saying what changed somewhere the eye
// isn't. It holds for `TOAST_HOLD_MS` and leaves. One at a time: a second
// replaces the first's text in place and holds again.
//
// A toast with actions (the expansion guard, docs/plans/expansion-guard.md)
// asks: it holds until the user answers. Each action runs on a press of its
// button or of its keys; any other key or a press elsewhere dismisses it,
// and that key or press then does what it always does.
//
// A status (a large write of your own, `components/LongWriteGate.tsx`) says
// what Aleph is doing while it does it: it holds until `clearStatus`, its
// text changed in place meanwhile, then leaves as any toast does.

import type { AncestorEntry } from '@aleph/shared'

export interface ToastAction {
  label: string
  /**
   * The keys that run it while the toast shows, as the keymap writes them
   * ('Mod+Alt+ArrowRight'). None: a button alone, where any key a row takes
   * would be the toast's (a reload's "Show what changed").
   */
  keys?: string
  run: () => void
  /**
   * A list the action opens in place of running (design-system D87's
   * overlay menu, from the action), which keeps the toast while it is open;
   * a pick runs its entry.
   */
  menu?: readonly ToastMenuEntry[]
}

/** One entry of an action's list: a place, as a search result shows it. */
export interface ToastMenuEntry {
  key: string
  title: string
  ancestors: AncestorEntry[]
  /** Beside the title, in the faint ink. */
  aside?: string
  run: () => void
}

export interface ToastMessage {
  id: number
  text: string
  actions: readonly ToastAction[]
  /** A status: `holding` while its work goes on, `ended` once it is done and the line leaves. */
  status?: 'holding' | 'ended'
}

/** How long a toast holds before it leaves. */
export const TOAST_HOLD_MS = 3000

let current: ToastMessage | null = null
let nextId = 1
const listeners = new Set<() => void>()

const tell = () => {
  for (const listener of listeners) listener()
}

/** Shows `text`, with `actions` when it asks something; its id, for `dismissToast`. */
export function showToast(text: string, actions: readonly ToastAction[] = []): number {
  current = { id: nextId++, text, actions }
  tell()
  return current.id
}

/**
 * Shows a status line, or changes the one showing in place: it holds until
 * `clearStatus`. A toast that came meanwhile gives way to it.
 */
export function showStatus(text: string): void {
  if (current?.status === 'holding') {
    if (current.text === text) return
    current = { ...current, text }
  } else current = { id: nextId++, text, actions: [], status: 'holding' }
  tell()
}

/** The status's work is done: its line leaves, saying `text` when given. A toast that replaced it stays. */
export function clearStatus(text?: string | null): void {
  if (current?.status !== 'holding') return
  current = { ...current, text: text ?? current.text, status: 'ended' }
  tell()
}

/** Gone, once it has left; a toast that replaced it stays. */
export function dismissToast(id: number): void {
  if (current?.id !== id) return
  current = null
  tell()
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function currentToast(): ToastMessage | null {
  return current
}
