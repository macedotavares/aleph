// Every `title` shows in the app's own tooltip (design-system D26): after a
// rest, below the element, and the native one never shows, since the
// attribute is off while the pointer is on the element and back once it
// leaves.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
`

test('a title shows in the app tooltip, and the native one stays off', async () => {
  const ws = await launchWith(LIST)
  try {
    const { page } = ws
    const button = page.getByRole('button', { name: 'Hide sidebar' })
    const text = await button.getAttribute('title')
    expect(text).toBeTruthy()

    await button.hover()
    await expect(button).not.toHaveAttribute('title', /.*/)
    const tip = page.locator('.app-tooltip')
    await expect(tip).toHaveText(present(text))
    const [b, t] = [present(await button.boundingBox()), present(await tip.boundingBox())]
    expect(t.y).toBeGreaterThan(b.y + b.height - 1)

    await page.mouse.move(600, 400)
    await expect(tip).toHaveCount(0)
    await expect(button).toHaveAttribute('title', present(text))
  } finally {
    await ws.close()
  }
})

// A crumb shown in full has nothing to add in a tooltip; a crumb cut short
// shows its whole label.
const LONG = 'A heading much longer than thirty characters'
const TRAIL = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
**** ${LONG}
***** Leaf
`

test('a title that repeats text shown in full stays off', async () => {
  const ws = await launchWith(TRAIL)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    // Rows start collapsed: hoist one level at a time.
    for (const name of ['Alpha', LONG, 'Leaf']) {
      const row = page.locator('.outline-item-row').filter({ has: page.getByText(name, { exact: true }) }).first()
      await row.locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText([name])
    }

    const tip = page.locator('.app-tooltip')
    const short = page.locator('.breadcrumb-bar .crumb', { hasText: 'Alpha' })
    await expect(short).toHaveAttribute('title', 'Alpha')
    await short.hover()
    await page.waitForTimeout(900)
    await expect(tip).toHaveCount(0)

    await page.mouse.move(600, 400)
    const cut = page.locator('.breadcrumb-bar .crumb', { hasText: 'A heading' })
    await cut.hover()
    await expect(tip).toHaveText(LONG)
  } finally {
    await ws.close()
  }
})
