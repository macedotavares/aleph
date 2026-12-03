// A sidebar row returns to the last view inside its section. A block opened
// from two sections is two views: a tagged node followed by a link sits under
// the Library, the same node hoisted in the Notebook under the Notebook. Read
// as one view, the Notebook's row did nothing (TASKS.md, Sidebar, 2026-10-05).

import { expect, test, type Page } from '@playwright/test'
import { dayHeading, monthHeading } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const JOSE = 'sr000000-0000-4000-a000-000000000001'
const now = new Date()

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** José Silva  :pessoa:
${drawer(JOSE)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** ${now.getFullYear()}
**** ${monthHeading(now.getFullYear(), now.getMonth() + 1)}
***** ${dayHeading(now.getFullYear(), now.getMonth() + 1, now.getDate())}
****** link para [[id:${JOSE}][José Silva]]
${drawer('sr000000-0000-4000-a000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer('sr000000-0000-4000-a000-000000000003')}`

// José in two places outside the Library, the Notebook and Team: a link to him is a
// jump with no path (an answer of 2026-10-08).
const TWO_PLACES = SOURCE.replace(
  '** Calendar',
  `*** Team\n${drawer('sr000000-0000-4000-a000-000000000004')}**** [[id:${JOSE}][José Silva]]\n** Calendar`,
)

// The page's own rows and titles. Recent lists José once his page has
// opened, as a row like the page's own, so a row or a link is read in the
// main view alone. Two titles stand for a moment while a page gives way to
// another, so a title is read as the list of them (docs/testing.md).
const MAIN = '.app-main:not(.app-main--side)'
const titles = (page: Page) => page.locator('.hoist-title')
const joseLink = (page: Page) => page.locator(`${MAIN} .inline-link`, { hasText: 'José Silva' }).first()

test('the Notebook returns to its own view of a node a link opened from the Library', async () => {
  const ws = await launchWith(TWO_PLACES)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${JOSE}"] .outline-item-bullet`).first().dblclick()
    const crumbs = page.locator('.breadcrumb-bar')
    await expect(titles(page)).toHaveText(['José Silva'])
    await expect(crumbs).toContainText('Notebook')

    // The link is a jump: with two places outside the Library, no path,
    // and no section lit for a node the Library files
    // (docs/plans/library-out-of-paths.md).
    // José's page lists today's link to him among its references: the
    // Calendar's link is clicked once his page has gone.
    await gotoSection(page, 'Calendar')
    await expect(titles(page)).toHaveCount(0)
    await joseLink(page).click()
    await expect(titles(page)).toHaveText(['José Silva'])
    await expect(crumbs).toHaveCount(0)
    await expect(page.locator('.sidebar-item--active')).toHaveCount(0)

    await page.locator('.sidebar-item', { has: page.locator('.sidebar-item-label', { hasText: /^Notebook$/ }) }).click()
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Notebook')
    await expect(crumbs).toContainText('Notebook')
    await expect(crumbs).not.toContainText('Library')
  } finally {
    await ws.close()
  }
})

// Your steps from TASKS.md (Outliner, 2026-10-05): a tagged node created in
// the Notebook, linked from today. Its page opens with no Library in the
// breadcrumbs, and, since the Library holds it, with no path at all (your
// answer of 2026-10-28, which replaced the one of 2026-10-08 for such a
// node); Back returns to today.
test('a link to a tagged node opens it with no path, and Back returns to today', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Calendar')
    await joseLink(page).click()
    await expect(titles(page)).toHaveText(['José Silva'])
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await expect(titles(page)).toHaveCount(0)
    await expect(joseLink(page)).toBeVisible()
  } finally {
    await ws.close()
  }
})
