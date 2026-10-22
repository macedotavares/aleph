// A row something in flight holds: Cmd+F's box, which may link into it
// (`lib/insert-link.ts`, docs/plans/s3-search-box.md), and the file picker,
// whose files land in it (`hooks/useAttachFiles.ts`). While it is held,
// what the row's blur does (an empty row trashed, a sole link made a clone)
// waits. An empty row the + just made is where the link or the file goes:
// trashed on the way into the box, it left Cmd+Enter nothing to link into
// (TASKS.md, 2026-10-08); trashed as the picker's panel took the window's
// focus, it left the picked file nowhere to land (the critical item,
// 2026-10-21).

/** The row was let go with the caret elsewhere: the blur it held runs now. */
export const SETTLE_BLUR_EVENT = 'aleph:settle-blur'

/** The row held now. One at a time: the box and the picker each take the caret's row. */
let held: HTMLElement | null = null

export function holdRow(el: HTMLElement): void {
  held = el
}

/** Whether something holds this row, so its blur waits. */
export function isRowHeld(el: HTMLElement | null): boolean {
  return el !== null && el === held
}

/**
 * Let the row go, when it is still the one held. `settle`: the caret left
 * it meanwhile, and the blur it held runs now. True when it was held.
 */
export function releaseRow(el: HTMLElement, settle: boolean): boolean {
  if (held !== el) return false
  held = null
  if (settle && el.isConnected) el.dispatchEvent(new CustomEvent(SETTLE_BLUR_EVENT))
  return true
}
