// The window's least width, which its page works out from the sidebar and the
// side pane so the main column keeps its own (#2230, `src/lib/window-floor.ts`).

import { BrowserWindow, screen, type WebContents } from 'electron'

/**
 * Holds the window `sender` is in at `width` or more, no wider than its display. `width` is in the
 * page's own pixels, which View › Zoom In makes larger than the window's. The edge drags no
 * narrower, and a window narrower already (restored from a launch, or with the
 * sidebar just shown) grows, staying on its display. A maximised or full
 * screen window is left as it is.
 */
export function holdLeastWidth(sender: WebContents, width: number): void {
  const win = BrowserWindow.fromWebContents(sender)
  if (win === null) return
  const bounds = win.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea
  const least = Math.min(Math.round(width * sender.getZoomFactor()), area.width)
  win.setMinimumSize(least, 0)
  if (bounds.width >= least || win.isMaximized() || win.isFullScreen()) return
  const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - least))
  win.setBounds({ ...bounds, x, width: least })
}
