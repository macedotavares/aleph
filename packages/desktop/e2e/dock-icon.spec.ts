// The Dock's icon follows the theme the app shows (electron/main/dock-icon.ts):
// the light icon in light, the dark one in dark, System following macOS.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row
`

test('choosing Light or Dark sets the matching Dock icon', async () => {
  const ws = await launchWith(ORG)
  const { page, app } = ws
  try {
    await gotoSection(page, 'Home')
    // Which of the two shipped icons each call sets, by its pixels.
    await app.evaluate(({ app: a, nativeImage }) => {
      const dir = `${process.resourcesPath}/dock`
      const png = (name: string) => nativeImage.createFromPath(`${dir}/${name}.png`).toPNG().toString('base64')
      const known: Record<string, string> = { [png('light')]: 'light', [png('dark')]: 'dark' }
      const g = globalThis as unknown as { dockIcons: string[] }
      g.dockIcons = []
      const set = a.dock!.setIcon.bind(a.dock)
      a.dock!.setIcon = (image) => {
        g.dockIcons.push(known[(image as Electron.NativeImage).toPNG().toString('base64')] ?? 'other')
        set(image)
      }
    })
    // The icon set last: a theme already on screen sets nothing new.
    const last = () => app.evaluate(() => (globalThis as unknown as { dockIcons: string[] }).dockIcons.at(-1) ?? null)

    await page.keyboard.press('Meta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    const theme = (label: string) => page.locator('.settings-pane .segmented-option', { hasText: label }).first().click()
    await theme('Light')
    await theme('Dark')
    await expect.poll(last).toBe('dark')
    await theme('Light')
    await expect.poll(last).toBe('light')
    await theme('Dark')
    await expect.poll(last).toBe('dark')
  } finally {
    await ws.close()
  }
})
