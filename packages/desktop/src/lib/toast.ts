// The toast (LR1, docs/plans/live-reload.md; design-system D103): one quiet
// line at the bottom of the window, saying what changed somewhere the eye
// isn't. It holds for `TOAST_HOLD_MS` and leaves. One at a time: a second
// replaces the first's text in place and holds again.

export interface ToastMessage {
  id: number
  text: string
}

/** How long a toast holds before it leaves. */
export const TOAST_HOLD_MS = 3000

let current: ToastMessage | null = null
let nextId = 1
const listeners = new Set<() => void>()

const tell = () => {
  for (const listener of listeners) listener()
}

export function showToast(text: string): void {
  current = { id: nextId++, text }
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
