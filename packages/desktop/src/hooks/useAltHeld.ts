// Whether ⌥ is down, for a menu that shows another entry while it is, as the
// Mac's own menus do (docs/plans/network-2-links.md, #2186). Heard from the
// start, since ⌥ may go down before the menu that asks has opened.

import { useSyncExternalStore } from 'react'

let held = false
const heard = new Set<() => void>()

function set(now: boolean): void {
  if (now === held) return
  held = now
  for (const tell of heard) tell()
}

const read = (e: KeyboardEvent | PointerEvent) => {
  set(e.altKey)
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', read, true)
  window.addEventListener('keyup', read, true)
  window.addEventListener('pointerdown', read, true)
  // Let go in another app, its keyup is never heard here.
  window.addEventListener('blur', () => {
    set(false)
  })
}

function subscribe(tell: () => void): () => void {
  heard.add(tell)
  return () => {
    heard.delete(tell)
  }
}

export const useAltHeld = (): boolean => useSyncExternalStore(subscribe, () => held)
