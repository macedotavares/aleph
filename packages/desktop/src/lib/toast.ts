// The toast (LR1, docs/plans/live-reload.md; design-system D103): one quiet
// line at the bottom of the window, saying what changed somewhere the eye
// isn't. It holds for `TOAST_HOLD_MS` and leaves. One at a time: a second
// replaces the first's text in place and holds again.
//
// A toast with actions (the expansion guard, docs/plans/expansion-guard.md)
// asks: it holds until the user answers. Each action runs on a press of its
// button or of its keys; any other key or a press elsewhere dismisses it,
// and that key or press then does what it always does. One given `answered`
// holds the same way with no action too (a node no longer shared with you,
// docs/plans/kept-copy.md), and hears it once it is answered or sent away.
// One that another toast takes the place of hears nothing.
// One given `left` hears once that it is no longer shown, whatever ended it: its
// time, an answer, or another toast in its place (the Undo notice of a held stop,
// docs/plans/kept-copy.md, question 2).
//
// A status (a large write of your own, `components/LongWriteGate.tsx`) says
// what Aleph is doing while it does it: it holds until `clearStatus`, its
// text and its bar changed in place meanwhile, then leaves as any toast does.
// A plain toast may be a failure too (`showToast`'s `failed`): a file Aleph can't
// read says so, and holds as a failed status does.
// One whose work failed says so and holds `TOAST_FAILURE_HOLD_MS` before it
// leaves (EA15d, docs/plans/ea15d-waiting-screens.md, decision 9). A status
// can carry an action, a large write's `Cancel` (EA15d part 4): it runs on
// a press of its button, and the status holds on; it never asks, so no other
// key or press sends the line away. One cancelled says so and holds as a
// toast does.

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
  /**
   * A status's action that has left (a large write's `Cancel` once its last
   * slice ran, or once it was pressed): drawn faded, taking no press, for
   * the line's last moments.
   */
  gone?: boolean
}

/** One entry of an action's list: a place, as a search result shows it. */
interface ToastMenuEntry {
  key: string
  title: string
  ancestors: AncestorEntry[]
  /** Beside the title, in the faint ink. */
  aside?: string
  run: () => void
}

/** How far a status's work has got, for the bar along the pill's lower edge. */
export interface ToastBar {
  done: number
  total: number
}

export interface ToastMessage {
  id: number
  text: string
  actions: readonly ToastAction[]
  /** A status: `holding` while its work goes on, `ended` once it is done and the line leaves. */
  status?: 'holding' | 'ended'
  /** A holding status's bar, while it draws one. */
  bar?: ToastBar
  /** A status whose work failed: it says so, and holds `TOAST_FAILURE_HOLD_MS`. */
  failed?: true
  /** Holds until answered: called when an action runs, or a key or a press elsewhere sends the toast away. */
  answered?: () => void
  /** Called once the toast is no longer shown: it left, or another took its place. */
  left?: () => void
}

/** How long a toast holds before it leaves. */
export const TOAST_HOLD_MS = 3000

/** How long a failure holds: a sentence with a consequence needs time to read. */
export const TOAST_FAILURE_HOLD_MS = 8000

/**
 * How a status's work ended: `done` leaves at once, `cancelled` and `held`
 * hold as a toast (`cancelled` says nothing changed; `held` says what was
 * done, for a quiet line the person may not have been looking at),
 * `failed` holds `TOAST_FAILURE_HOLD_MS`.
 */
export type StatusEnd = 'done' | 'cancelled' | 'held' | 'failed'

let current: ToastMessage | null = null
let nextId = 1
const listeners = new Set<() => void>()

const tell = () => {
  for (const listener of listeners) listener()
}

/** `next` shown in place of what shows now, which hears that it left when it is another toast. */
function become(next: ToastMessage | null): void {
  const was = current
  current = next
  tell()
  if (was !== null && was.id !== next?.id) was.left?.()
}

/**
 * Shows `text`, with `actions` when it asks something, as a failure when `options.failed` says so, holding until
 * answered when `options.answered` is given, and telling `options.left` once it is no longer shown; its id, for
 * `dismissToast`.
 */
export function showToast(text: string, actions: readonly ToastAction[] = [], options?: { failed?: true; answered?: () => void; left?: () => void }): number {
  const { failed, answered, left } = options ?? {}
  const id = nextId++
  become({
    id,
    text,
    actions,
    ...(failed === true ? { failed } : {}),
    ...(answered === undefined ? {} : { answered }),
    ...(left === undefined ? {} : { left }),
  })
  return id
}

/** What a status's actions show: two alike draw alike. */
const actionsShown = (actions: readonly ToastAction[]): string => actions.map((a) => `${a.label} ${a.keys ?? ''} ${a.gone === true ? 'gone' : ''}`).join('|')

/**
 * Shows a status line, or changes the one showing in place, with its bar
 * when it draws one and its actions (a large write's `Cancel`): it holds
 * until `clearStatus`. A toast that came meanwhile gives way to it.
 */
export function showStatus(text: string, bar?: ToastBar, actions: readonly ToastAction[] = []): void {
  if (current?.status === 'holding') {
    if (
      current.text === text &&
      current.bar?.done === bar?.done &&
      current.bar?.total === bar?.total &&
      actionsShown(current.actions) === actionsShown(actions)
    )
      return
    current = { id: current.id, text, actions, status: 'holding', ...(bar === undefined ? {} : { bar }) }
    tell()
  } else become({ id: nextId++, text, actions, status: 'holding', ...(bar === undefined ? {} : { bar }) })
}

/**
 * The status's work is over: its line leaves, saying `text` when given,
 * with no bar and no action. `done` leaves at once; `cancelled` says
 * nothing changed and `held` says what was done, each holding
 * `TOAST_HOLD_MS`; `failed` says what didn't happen and holds
 * `TOAST_FAILURE_HOLD_MS`. A toast that replaced it stays.
 */
export function clearStatus(text?: string | null, end: StatusEnd = 'done'): void {
  if (current?.status !== 'holding') return
  const said = text ?? current.text
  const { id } = current
  current =
    end === 'failed'
      ? { id, text: said, actions: [], failed: true }
      : end === 'cancelled' || end === 'held'
        ? { id, text: said, actions: [] }
        : { id, text: said, actions: [], status: 'ended' }
  tell()
}

/** Gone, once it has left; a toast that replaced it stays. */
export function dismissToast(id: number): void {
  if (current?.id !== id) return
  become(null)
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
