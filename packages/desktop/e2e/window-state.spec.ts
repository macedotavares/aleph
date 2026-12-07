// The window opens where it was left, at the size it had (TASKS.md, App &
// settings: it opened at 1200 × 800 every time).

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

test('a moved and resized window reopens where and as it was', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    // A place on the primary display's work area, whatever the machine.
    const wanted = await ws.app.evaluate(({ BrowserWindow, screen }) => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      const area = screen.getPrimaryDisplay().workArea
      const b = { x: area.x + 60, y: area.y + 40, width: Math.min(900, area.width - 80), height: Math.min(640, area.height - 60) }
      inPage(BrowserWindow.getAllWindows()[0]).setBounds(b)
      return b
    })
    await ws.reopen()
    const got = await ws.app.evaluate(({ BrowserWindow }) => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      return inPage(BrowserWindow.getAllWindows()[0]).getBounds()
    })
    expect(got).toEqual(wanted)
  } finally {
    await ws.close()
  }
})
