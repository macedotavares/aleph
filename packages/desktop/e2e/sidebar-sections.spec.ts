// The sidebar's sections under its main ones fold (TASKS.md, Sidebar; your
// answer of 2026-10-16): Pinned's head folds it, its title staying where it
// is, the chevron at the head's right under the pointer, as a Mac
// sidebar's; folded stays folded across a reload, a view state of this Mac.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-16 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ALPHA = 'ss000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project Alpha
${drawer(ALPHA)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ALPHA}][Project Alpha]]
`

test('Pinned folds from its head, its title in place, and stays folded across a reload', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const head = page.locator('.sidebar-section-head', { hasText: 'Pinned' })
    const chevron = head.locator('.sidebar-section-chevron')
    await page.mouse.move(600, 400)
    await expect(chevron).toHaveCSS('visibility', 'hidden')
    const box = (await head.boundingBox())!
    await page.mouse.move(box.x + 30, box.y + box.height / 2)
    await expect(chevron).toHaveCSS('visibility', 'visible')
    // The chevron at the head's right.
    const mark = (await chevron.boundingBox())!
    expect(mark.x + mark.width).toBeGreaterThan(box.x + box.width - 16)

    const title = await page.locator('.sidebar-section-title', { hasText: 'Pinned' }).boundingBox()
    await page.mouse.click(box.x + 30, box.y + box.height / 2)
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.sidebar-pinned-title')).toHaveCount(0)
    expect(await page.locator('.sidebar-section-title', { hasText: 'Pinned' }).boundingBox()).toEqual(title)

    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.sidebar-pinned-title')).toHaveCount(0)
    await head.click()
    await expect(page.locator('.sidebar-pinned-title')).toHaveText('Project Alpha')
  } finally {
    await ws.close()
  }
})
