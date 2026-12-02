// The window's controls where the system draws none over a hidden title bar
// (`windowControls`): Windows and Linux ask for Electron's overlay, the Mac
// keeps its traffic lights. Found by the Ports run of 2026-12-01: the Windows
// build had no minimize, maximize or close at all.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WINDOW_CONTROLS_HEIGHT, windowControls } from './platform.js'

describe('windowControls', () => {
  it('asks for none on the Mac, whose traffic lights stay', () => {
    expect(windowControls('darwin', false)).toBeNull()
    expect(windowControls('darwin', true)).toBeNull()
  })

  it('asks for the overlay on Windows and Linux, on no ground of its own, its symbols in the theme’s ink', () => {
    for (const platform of ['win32', 'linux'] as const) {
      const light = windowControls(platform, false)
      const dark = windowControls(platform, true)
      expect(light).toEqual({ color: '#00000000', symbolColor: '#15161e', height: WINDOW_CONTROLS_HEIGHT })
      expect(dark).toEqual({ color: '#00000000', symbolColor: '#e8e9f2', height: WINDOW_CONTROLS_HEIGHT })
    }
  })

  it('is as tall as the chrome band, so its symbols sit on the titlebar’s line', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../../src/styles/outliner.css'), 'utf8')
    const px = (name: string) => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(css)?.[1])
    expect(css).toMatch(/--chrome-band:\s*calc\(2 \* var\(--titlebar-top\) \+ var\(--titlebar-height\)\)/)
    expect(WINDOW_CONTROLS_HEIGHT).toBe(2 * px('--titlebar-top') + px('--titlebar-height'))
  })
})
