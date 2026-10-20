// The toast (LR1, docs/plans/live-reload.md; design-system D103): one quiet
// line at the bottom of the window, saying what changed somewhere the eye
// isn't. It holds for `TOAST_HOLD_MS` and leaves. One at a time: a second
// replaces the first's text in place and holds again.
//
// A toast with actions (the expansion guard, docs/plans/expansion-guard.md)
// asks: it holds until the user answers. Each action runs on a press of its
// button or of its keys; any other key or a press elsewhere dismisses it,
// and that key or press then does what it always does.

export interface ToastAction {
  label: string
  /** The keys that run it while the toast shows, as the keymap writes them ('Mod+Alt+ArrowRight'). */
  keys: string
  run: () => void
}

export interface ToastMessage {
  id: number
  text: string
  actions: readonly ToastAction[]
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
