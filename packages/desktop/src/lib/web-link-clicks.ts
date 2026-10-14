// A web link in the editor is an `<a>` (lib/editor-dom.ts), so Chromium
// would follow a click on one wherever the text isn't editable, and open a
// window for a Cmd+click. A link opens here one way: Cmd+click, on the
// press, in the browser (`useAutoLinkClick`). So every click on one is held
// back, once for the whole window.
export function holdWebLinkClicks(): void {
  const hold = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('a.web-link') !== null) e.preventDefault()
  }
  document.addEventListener('click', hold, true)
  document.addEventListener('auxclick', hold, true)
}
