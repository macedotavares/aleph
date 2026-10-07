// The Dock's icon follows the theme the app shows (2026-10-07): the light
// icon in light, the dark one in dark, System following macOS. The renderer
// hands its choice to `nativeTheme.themeSource` (`aleph:set_theme`), so
// `shouldUseDarkColors` is the theme on screen, and `updated` fires on every
// change of it.
//
// macOS lets a running app set its Dock and app-switcher icon, nothing more.
// Finder, Launchpad and the Dock while Aleph is closed show the icon in the
// bundle (build/icon.icns, the dark one). Both are set here, the dark one
// too, so a running Aleph shows the icon its theme says whatever macOS has
// cached for the bundle. Both sit on Apple's grid: an 824 px body on a
// 1024 px canvas, as the bundle's does.

import { app, nativeImage, nativeTheme } from 'electron'
import path from 'node:path'

export function followThemeWithDockIcon(): void {
  if (process.platform !== 'darwin' || app.dock === undefined) return
  // Shipped by electron-builder's extraResources; `pnpm dev` reads build/.
  const dir = app.isPackaged ? path.join(process.resourcesPath, 'dock') : path.join(app.getAppPath(), 'build', 'dock')
  const light = nativeImage.createFromPath(path.join(dir, 'light.png'))
  const dark = nativeImage.createFromPath(path.join(dir, 'dark.png'))
  let shown: 'light' | 'dark' | null = null
  const apply = () => {
    const want = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    const image = want === 'dark' ? dark : light
    if (want === shown || image.isEmpty()) return
    app.dock?.setIcon(image)
    shown = want
  }
  apply()
  nativeTheme.on('updated', apply)
}
