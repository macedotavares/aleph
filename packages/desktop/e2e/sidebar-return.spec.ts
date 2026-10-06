// A sidebar row returns to the last view inside its section. A block opened
// from two sections is two views: a tagged node followed by a link sits under
// the Library, the same node hoisted in Home under Home. Read as one view,
// Home's row did nothing (TASKS.md, Sidebar, 2026-10-05).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const JOSE = 'sr000000-0000-4000-a000-000000000001'
const now = new Date()
const MONTH = now.toLocaleString('en-US', { month: 'long' })

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** José Silva  :pessoa:
${drawer(JOSE)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** ${now.getFullYear()}
**** ${MONTH}
***** ${now.getDate()}
****** link para [[id:${JOSE}][José Silva]]
${drawer('sr000000-0000-4000-a000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer('sr000000-0000-4000-a000-000000000003')}`

test('Home returns to its own view of a node a link opened from the Library', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${JOSE}"] .outline-item-bullet`).first().dblclick()
    const crumbs = page.locator('.breadcrumb-bar')
    await expect(page.locator('.hoist-title')).toHaveText('José Silva')
    await expect(crumbs).toContainText('Home')

    await gotoSection(page, 'Calendar')
    await page.locator('.inline-link', { hasText: 'José Silva' }).first().click()
    await expect(page.locator('.hoist-title')).toHaveText('José Silva')
    await expect(crumbs).toContainText('Library')

    await page.locator('.sidebar-item', { hasText: 'Home' }).first().click()
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Home')
    await expect(crumbs).toContainText('Home')
    await expect(crumbs).not.toContainText('Library')
  } finally {
    await ws.close()
  }
})
