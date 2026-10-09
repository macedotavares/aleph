import { isModKey } from './keys.js'

// An outline that takes no edits: a past version in view (H2,
// docs/plans/history.md) and the Trash's entries (TV1,
// docs/plans/trash-view.md). Input, the editing keys, cut, paste, drops and
// drags are stopped in the capture phase, before they reach a row, and the
// main process refuses any write that gets through.

/** A key that would edit the outline; typing itself is `beforeinput`'s. */
export function editsOutline(e: KeyboardEvent): boolean {
  if (isModKey(e)) {
    const key = e.key.toLowerCase()
    // Copy, select all, find, Back and Forward, Settings, and stepping a trail read.
    if (!e.shiftKey && ['c', 'a', 'f', '[', ']', ','].includes(key)) return false
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return false
    if (!e.shiftKey && !e.altKey && e.key.startsWith('Arrow')) return false
    return true
  }
  return ['Enter', 'Tab', 'Backspace', 'Delete'].includes(e.key) || (e.altKey && e.shiftKey && e.key.startsWith('Arrow'))
}

/**
 * Stop every edit whose target `within` accepts, until the returned function
 * is called. `contextMenu` stops the row menu too (a version in view has
 * none); the Trash leaves the menu to its rows, since an entry keeps Restore
 * and Delete for good on its own.
 */
export function freezeOutline(within: (target: EventTarget | null) => boolean, opts: { contextMenu: boolean }): () => void {
  const stop = (e: Event) => {
    if (!within(e.target)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const onKey = (e: KeyboardEvent) => {
    if (within(e.target) && editsOutline(e)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  const events = ['beforeinput', 'paste', 'cut', 'drop', 'dragstart', ...(opts.contextMenu ? ['contextmenu'] : [])]
  for (const name of events) document.addEventListener(name, stop, true)
  document.addEventListener('keydown', onKey, true)
  return () => {
    for (const name of events) document.removeEventListener(name, stop, true)
    document.removeEventListener('keydown', onKey, true)
  }
}
