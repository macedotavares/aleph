// A new tab (W1, docs/plans/tabs-and-windows.md) starts at the search box,
// as Arc's does (your answer, 2026-10-16): the + in the tab bar, the File
// menu's New Tab (Cmd+T) and the palette's ask for one here, and the box,
// which lives with the page (`AppContent`), opens for it. What it opens goes
// to a new tab; Escape leaves no tab behind.

export const NEW_TAB_EVENT = 'aleph:new-tab'

export function requestNewTab(): void {
  window.dispatchEvent(new Event(NEW_TAB_EVENT))
}
