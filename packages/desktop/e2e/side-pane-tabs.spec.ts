// The side pane's tabs (side-pane-tabs, docs/plans/side-pane-tabs.md; design
// system D135; backlog 01a1f00e and 01a1f010-9): a tab per feature, the Page
// tab, the Map tab and a tab per tool, Connect… the first. One thing alone
// shows today's bar, Connect's naming the tool and nothing else, its × whole;
// from the second, the window's tabs. Each tab closes on its own ×, Cmd+W
// closes the one in front and the pane goes with its last. A tab behind keeps
// its layout out of the window and takes no drop. The Map tab's part is in
// map.spec.ts.

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { centreBelow, elementInk, inkIn, textInk, type Ink } from './ink.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const id = (n: number) => `st000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const LONG = 'When two features require the side pane, display them as tabs, each closing on its own'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(id(1))}**** A step
${drawer(id(2))}***** A detail
${drawer(id(3))}*** Notes
${drawer(id(4))}*** ${LONG}
${drawer(id(5))}`

const side = (page: Page) => page.locator('.side-pane')
const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const strip = (page: Page) => side(page).locator('.titlebar-tab .titlebar-tab-title')
const front = (page: Page) => side(page).locator('.titlebar-tab.is-active .titlebar-tab-title')
const row = (scope: Locator, title: string) =>
  scope.locator('.outline-item-row[data-row-key]', { has: scope.page().locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) }).first()

/** What the File menu's Close Tab sends: the suite's window isn't focused, so the menu's own lookup finds none. */
const closeTabByIpc = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.webContents.getURL().endsWith('#capture')) w.webContents.send('aleph:close-tab')
  })

async function openToSide(page: Page, title: string) {
  await row(main(page), title).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
}

/** Connect… on a row of the main view, its picker closed again. */
async function connectOn(page: Page, title: string) {
  await row(main(page), title).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
  await expect(page.locator('.picker-popover')).toBeVisible()
  await expect(page.locator('.picker-search')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.picker-popover')).toHaveCount(0)
  await expect(page.locator('.helper-pane')).toBeVisible()
}

/** An element's ink; a faint mark (a disabled button's icon) read again at a lower threshold. */
async function inkOf(page: Page, el: Locator): Promise<Ink> {
  try {
    return await elementInk(page, el, 0)
  } catch {
    const b = present(await el.boundingBox())
    const ink = await inkIn(page, b, 25)
    if (ink === null) throw new Error('the element draws nothing')
    return ink
  }
}

test('one thing alone shows today\'s bar; Connect\'s names the tool alone, its × whole', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await openToSide(page, 'Project')
    await expect(side(page).locator('.hoist-title').last()).toHaveText('Project')
    await expect(side(page).locator('.titlebar-tabs')).toHaveCount(0)
    await expect(side(page).getByLabel('Close the side pane')).toBeVisible()
    await expect(side(page).getByLabel('Back in the side pane')).toBeVisible()
    await expect(side(page).locator('.side-pane-title')).toHaveText('')
    await side(page).getByLabel('Close the side pane').click()
    await expect(side(page)).toHaveCount(0)

    await connectOn(page, LONG)
    await expect(side(page).locator('.side-pane-bar')).toHaveText('Connect')
    await expect(side(page).locator('.titlebar-tabs')).toHaveCount(0)
    const close = side(page).getByRole('button', { name: 'Close Connect' })
    expect(present(await close.boundingBox()).width).toBeGreaterThanOrEqual(31.5)
  } finally {
    await ws.close()
  }
})

test('a page to the side, then Connect…: two tabs, the page first; each keeps its place; closing Connect returns to the page', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await openToSide(page, 'Project')
    await expect(side(page).locator('.hoist-title').last()).toHaveText('Project')
    await row(side(page), 'A step').locator('.outline-item-bullet').first().dblclick()
    await expect(side(page).locator('.hoist-title').last()).toHaveText('A step')

    await connectOn(page, 'Notes')
    await expect(strip(page)).toHaveText(['A step', 'Connect'])
    await expect(front(page)).toHaveText('Connect')
    // The bar's walks stay, and belong to the tab in front: a tool has none.
    await expect(side(page).getByLabel('Back in the side pane')).toBeDisabled()
    await expect(side(page).locator('.hoist-title', { hasText: 'A step' })).toBeHidden()

    // The page behind kept its place, and its Back.
    await side(page).locator('.titlebar-tab', { hasText: 'A step' }).locator('.titlebar-tab-title').click()
    await expect(side(page).locator('.hoist-title', { hasText: 'A step' })).toBeVisible()
    await expect(side(page).locator('.helper-pane')).toBeHidden()
    await expect(side(page).locator('.helper-pane')).toHaveCount(1)
    await expect(side(page).getByLabel('Back in the side pane')).toBeEnabled()

    // So did the tool: its question.
    await side(page).locator('.titlebar-tab', { hasText: 'Connect' }).locator('.titlebar-tab-title').click()
    await expect(side(page).locator('.helper-pane .connect-question')).toHaveText('Notes → Connect to…')

    // Its own ×, on the tab under the pointer.
    await side(page).locator('.titlebar-tab', { hasText: 'Connect' }).hover()
    await side(page).getByRole('button', { name: 'Close Connect' }).click()
    await expect(side(page).locator('.titlebar-tabs')).toHaveCount(0)
    await expect(side(page).getByLabel('Close the side pane')).toBeVisible()
    await expect(side(page).locator('.hoist-title', { hasText: 'A step' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('Cmd+W in the pane closes the tab in front, then the next, and the pane goes with its last', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await openToSide(page, 'Project')
    await expect(side(page).locator('.hoist-title').last()).toHaveText('Project')
    await connectOn(page, 'Notes')
    await expect(strip(page)).toHaveText(['Project', 'Connect'])
    // The question's field holds the focus, inside the pane.
    expect(await page.evaluate(() => document.activeElement?.closest('.side-pane') != null)).toBe(true)

    await closeTabByIpc(app)
    await expect(side(page).locator('.helper-pane')).toHaveCount(0)
    await expect(side(page)).toBeVisible()
    await expect(side(page).locator('.hoist-title').last()).toHaveText('Project')
    // The focus moved to the tab that came forward, so the next one closes the next tab and never the window.
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.side-pane') != null)).toBe(true)

    await closeTabByIpc(app)
    await expect(side(page)).toHaveCount(0)
    await expect(row(main(page), 'Project')).toBeVisible()
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a tab behind takes no drop: a row dragged over Connect leaves the page under it as it was', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await openToSide(page, 'Project')
    await expect(side(page).locator('.hoist-title').last()).toHaveText('Project')
    // Where the page's own row stands, which Connect then covers.
    const step = present(await row(side(page), 'A step').boundingBox())
    await connectOn(page, 'Notes')

    const bullet = present(await row(main(page), 'Notes').locator('.outline-item-bullet').first().boundingBox())
    await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
    await page.mouse.down()
    await page.mouse.move(step.x + step.width / 2, step.y + step.height - 3, { steps: 12 })
    await expect(page.locator('.outliner-dnd-indicator')).toHaveCount(0)
    await page.mouse.up()

    // Nothing moved: Notes under Home, Project's children only A step.
    await page.waitForTimeout(1500)
    const text = workspaceText(ws.dir)
    expect(text).toMatch(/\n\*\*\* Notes\n/)
    expect(text).not.toMatch(/\n\*{4,} Notes\n/)
    expect(text.match(/^\*{4} /gm)).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

test('a long name ends in an ellipsis in a 320 px pane, whole on hover', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.evaluate(() => { document.documentElement.style.setProperty('--side-pane-width', '320px') })
    await openToSide(page, LONG)
    await expect(side(page).locator('.hoist-title').last()).toHaveText(LONG)
    await connectOn(page, 'Notes')
    await expect(strip(page)).toHaveCount(2)

    const first = strip(page).first()
    expect(await first.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect(first).toHaveAttribute('title', LONG)
    const paneRight = present(await side(page).boundingBox()).x + present(await side(page).boundingBox()).width
    const tabs = side(page).locator('.titlebar-tab')
    for (let i = 0; i < 2; i++) {
      const b = present(await tabs.nth(i).boundingBox())
      expect(b.width).toBeGreaterThanOrEqual(64)
      expect(b.x + b.width).toBeLessThanOrEqual(paneRight)
    }
  } finally {
    await ws.close()
  }
})

test('dragging the pane\'s left edge resizes it and selects no row; a drag from the page still does', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await openToSide(page, 'Project')
    const selectedRows = () => page.locator('.outline-item-row.is-selected').count()
    const before = present(await side(page).boundingBox())
    // Press on the handle (it straddles the pane's left edge), drag left over the rows, release.
    const rowBox = present(await row(main(page), 'Project').boundingBox())
    const y = rowBox.y + rowBox.height / 2
    await page.mouse.move(before.x + 1, y)
    await page.mouse.down()
    await page.mouse.move(before.x - 120, y + 120, { steps: 10 })
    expect(await selectedRows()).toBe(0)
    await page.mouse.up()
    const after = present(await side(page).boundingBox())
    expect(after.width).toBeGreaterThan(before.width + 80)
    expect(await selectedRows()).toBe(0)
    await expect(page.locator('.outliner-marquee')).toHaveCount(0)

    // A drag that starts in the page's whitespace still sweeps rows.
    const a = present(await row(main(page), 'Project').boundingBox())
    const b = present(await row(main(page), 'Notes').boundingBox())
    await page.mouse.move(a.x + a.width - 4, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(a.x + a.width - 30, b.y + b.height - 2, { steps: 8 })
    await page.mouse.up()
    expect(await selectedRows()).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`the × and the names sit on their marks, ${theme}`, async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await gotoSection(page, 'Notebook')
      await connectOn(page, 'Notes')
      await page.waitForTimeout(400)
      // The lone Connect bar: its × on its name's line.
      const lone = centreBelow(
        await inkOf(page, side(page).getByRole('button', { name: 'Close Connect' })),
        await textInk(page, side(page).locator('.helper-pane-title'), 'C'),
      )
      expect(Math.abs(lone)).toBeLessThanOrEqual(0.75)

      // The strip: a tab's × and the bar's Forward on its name's line.
      await openToSide(page, 'Project')
      await expect(strip(page)).toHaveText(['Connect', 'Project'])
      await side(page).locator('.titlebar-tab', { hasText: 'Connect' }).locator('.titlebar-tab-title').click()
      const tab = side(page).locator('.titlebar-tab', { hasText: 'Project' })
      await tab.hover()
      await page.waitForTimeout(400)
      const name = await textInk(page, tab.locator('.titlebar-tab-title'), 'P')
      expect(Math.abs(centreBelow(await inkOf(page, tab.locator('.titlebar-tab-close')), name))).toBeLessThanOrEqual(0.75)
      expect(Math.abs(centreBelow(await inkOf(page, side(page).getByLabel('Forward in the side pane')), name))).toBeLessThanOrEqual(0.75)
    } finally {
      await ws.close()
    }
  })
}
