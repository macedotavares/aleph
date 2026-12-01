// A drag let go where nothing takes it does nothing (S1,
// docs/engine.md, The window's own page). Chromium's
// default for a link or a file dropped on a page that doesn't cancel the
// drag is to load it in the window; Electron's windows have that off, and
// the main process refuses any load away from Aleph's page. This is the
// window's own layer: a drag over a place that takes no drop shows the
// no-drop cursor, and its drop is cancelled. A place that takes drops (the
// outline's files, a row's move, a clause's) cancels the event itself, and
// this leaves it alone; so does an editor, where a drop of text lands as
// typing does.

function inEditor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return target.closest('input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]') !== null
}

/** Refuse a drop where nothing on the page takes it. Returns its removal. */
export function guardDrops(target: Window): () => void {
  const over = (e: DragEvent) => {
    if (e.defaultPrevented || inEditor(e.target)) return
    e.preventDefault()
    if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'none'
  }
  const drop = (e: DragEvent) => {
    if (e.defaultPrevented || inEditor(e.target)) return
    e.preventDefault()
  }
  target.addEventListener('dragenter', over)
  target.addEventListener('dragover', over)
  target.addEventListener('drop', drop)
  return () => {
    target.removeEventListener('dragenter', over)
    target.removeEventListener('dragover', over)
    target.removeEventListener('drop', drop)
  }
}
