// Random node (the answers of 2026-10-08 and 09): a node from the Library,
// the filed ones, opened by chance from the palette or Cmd+Shift+L, so old
// notes come back; never the page already open.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ids = ['rn000000-0000-4000-a000-000000000001', 'rn000000-0000-4000-a000-000000000002', 'rn000000-0000-4000-a000-000000000003']
const NAMES = ['Alpha note', 'Beta note', 'Gamma note']

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a row at home
** Library
${drawer('00000000-0000-0000-0000-000000000002')}${NAMES.map((n, i) => `*** ${n}\n${drawer(present(ids[i]))}`).join('')}`

test('the palette and Cmd+Shift+L open a Library node by chance, never the one open', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const title = page.locator('.hoist-title')
    // The title once its transition is over: a hoist draws the old one out
    // as the new one comes in.
    const settled = async () => {
      await expect(title).toHaveCount(1)
      await page.waitForTimeout(250)
      await expect(title).toHaveCount(1)
      return (await title.textContent())?.trim() ?? ''
    }

    // From the palette.
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Actions' })
    await expect(palette).toBeVisible()
    await page.keyboard.type('random')
    await expect(palette.locator('.global-search-item--selected')).toContainText('Random node')
    await page.keyboard.press('Enter')
    const first = await settled()
    expect(NAMES).toContain(first)

    // From the key, ten times: a Library node every time, and never the
    // page already open.
    let before = first
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('ControlOrMeta+Shift+l')
      await expect(title.first()).not.toHaveText(before)
      const now = await settled()
      expect(NAMES).toContain(now)
      expect(now).not.toBe(before)
      before = now
    }
  } finally {
    await ws.close()
  }
})
