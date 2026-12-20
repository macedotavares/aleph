// Tabs and a second window (W1, docs/plans/tabs-and-windows.md): a view
// per tab, each with its own Back and Forward; the tab bar shows from two
// tabs; Ctrl+Tab steps between them; a new tab starts at the search box
// (2026-10-16); a second window, from File › New Window, sees what the first
// writes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'
import { editorWithText } from './rows.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const { drawer } = madeAt(STAMP)
const PROJECT = 'w1000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** A step
${drawer('w1000000-0000-4000-a000-000000000002')}*** Notes
${drawer('w1000000-0000-4000-a000-000000000003')}`

const tabs = (page: Page) => page.locator('.titlebar-tab .titlebar-tab-title')

test('a row opens in a new tab; each tab keeps its view; Ctrl+Tab steps; × closes', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)

    await editorWithText(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    await expect(page.locator('.hoist-title')).toHaveText('Project')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
    // A tab is as tall as the titlebar's buttons, on their line.
    const tab = present(await page.locator('.titlebar-tab').first().boundingBox())
    const back = present(await page.locator('.main-titlebar .titlebar-btn[aria-label="Back"]').boundingBox())
    expect([tab.y, tab.height]).toEqual([back.y, back.height])

    // The first tab kept its view.
    await page.keyboard.press('Control+Tab')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notebook')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(editorWithText(page, 'Notes')).toBeVisible()

    // Anywhere on a tab shows it: its corner, clear of its title's text.
    const other = present(await page.locator('.titlebar-tab').nth(1).boundingBox())
    await page.mouse.click(other.x + 3, other.y + 3)
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
    await page.keyboard.press('Control+Tab')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notebook')

    // + opens the search box, as Arc's new tab does; Escape leaves no tab.
    const search = page.locator('.global-search-modal')
    await page.locator('.titlebar-tab-new').click()
    await expect(search).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(search).toHaveCount(0)
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    // What it opens goes to a new tab, beside the one showing.
    await page.locator('.titlebar-tab-new').click()
    await page.keyboard.type('Notes')
    await expect(page.locator('.global-search-item--selected')).toContainText('Notes')
    await page.keyboard.press('Enter')
    await expect(tabs(page)).toHaveText(['Notebook', 'Notes', 'Project'])
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notes')
    await expect(page.locator('.hoist-title')).toHaveText('Notes')

    // The active tab's × waits for the pointer, as every tab's does (the answer of 2026-11-17).
    const active = page.locator('.titlebar-tab.is-active')
    await page.mouse.move(0, 400)
    await expect(active.locator('.titlebar-tab-close')).toBeHidden()
    // Closing the active tab shows its neighbour; down to one, the bar goes.
    await active.hover()
    await active.locator('.titlebar-tab-close').click()
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    // A tab's × shows under the pointer.
    const home = page.locator('.titlebar-tab', { hasText: 'Notebook' })
    await home.hover()
    await home.locator('.titlebar-tab-close').click()
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)
    // Notes' title may still be leaving (the title's morph) as Project's shows.
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.hoist-title')).toHaveText('Project')
  } finally {
    await ws.close()
  }
})

test('a tab shows as active from the press, while the page fades to it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
    // The bar's active tab, read at the click and a frame on: the press is
    // answered at once, where the bar waited for the page (a recording,
    // 2026-10-17).
    const home = present(await page.locator('.titlebar-tab', { hasText: 'Notebook' }).boundingBox())
    // The listener is in before the press: a page still busy with the new
    // tab's fade runs the click before an evaluate sent ahead of it, and
    // the reads waited for a click that had passed (2026-11-20, 1 run in 20).
    await page.evaluate(() => {
      const read = () => document.querySelector('.titlebar-tab.is-active .titlebar-tab-title')?.textContent ?? ''
      const w = window as unknown as { seenAtPress?: string[] }
      document.addEventListener('click', () => {
        const at = [read()]
        requestAnimationFrame(() => { at.push(read()); w.seenAtPress = at })
      }, { once: true })
    })
    await page.mouse.click(home.x + 12, home.y + home.height / 2)
    await expect.poll(() => page.evaluate(() => (window as unknown as { seenAtPress?: string[] }).seenAtPress ?? null)).toEqual(['Notebook', 'Notebook'])
    await expect(page.locator('.hoist-title')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a row opened in a new tab keeps the path it has where it stands', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'Project').click()
    await page.keyboard.press('ControlOrMeta+Period')
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.hoist-title')).toHaveText('Project')
    // From its row menu: the step walked to, Home › Project above it, as a
    // hoist from here would show it (the Inbox, 2026-10-17).
    await editorWithText(page, 'A step').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('A step')
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveText(['Notebook', 'Project'])
  } finally {
    await ws.close()
  }
})

test("the File menu's New Tab (Cmd+T) opens the search box too, and Cmd+Shift+T tags a row", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    // The menu takes Cmd+T before the window, so its item is pressed here.
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Tab')?.click()
    })
    await expect(page.locator('.global-search-modal')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)

    await editorWithText(page, 'Notes').click()
    await page.keyboard.press('ControlOrMeta+Shift+t')
    await expect(page.locator('.block-tag-input')).toBeFocused()
  } finally {
    await ws.close()
  }
})

test('a second window sees what the first writes', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const next = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Window')?.click()
    })
    const second = await next
    await second.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(second, 'Notebook')
    await expect(editorWithText(second, 'Notes')).toBeVisible()

    // An edit in the first window reaches the second.
    await editorWithText(page, 'Notes').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' for Friday')
    await expect(editorWithText(second, 'Notes for Friday')).toBeVisible({ timeout: 10_000 })

    // The theme is the app's (the answer of 2026-10-09): set in the second
    // window, the first takes it at once, page and sidebar, and its own
    // Settings say so; set back in the first, the second follows.
    const theme = (p: Page) => p.evaluate(() => document.documentElement.getAttribute('data-theme'))
    await second.getByRole('button', { name: 'Settings', exact: true }).click()
    await second.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await second.getByRole('radio', { name: 'Dark' }).click()
    await expect.poll(() => theme(second)).toBe('dark')
    await expect.poll(() => theme(page)).toBe('dark')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await page.getByRole('radio', { name: 'Light' }).click()
    await expect.poll(() => theme(page)).toBe('light')
    await expect.poll(() => theme(second)).toBe('light')
    await expect(second.getByRole('radio', { name: 'Light' })).toBeChecked()
  } finally {
    await ws.close()
  }
})

// A tab switched back to is as it was left (the Inbox, 2026-10-18): its
// scroll, the rows open on it, a row's References open, with a page from
// another section in the tab between, which unmounts the first.
const id = (n: number) => `w1000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
let filler = ''
for (let i = 10; i < 70; i++) filler += `*** filler row ${i}\n${drawer(id(i))}`
const KEPT = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** alpha
${drawer(id(1))}**** alpha's child
${drawer(id(2))}*** beta
${drawer(id(3))}*** mentions [[id:${id(3)}][beta]]
${drawer(id(4))}${filler}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** far node  :t:
${drawer(id(7))}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** t
${drawer(id(9))}`

test('a tab switched back to keeps its scroll, its open rows and a row’s References', async () => {
  const ws = await launchWith(KEPT)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'alpha').click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(editorWithText(page, "alpha's child")).toBeVisible()
    await page.locator('.outline-item-row', { has: editorWithText(page, 'beta') }).locator('.block-reference-count').first().click()
    await expect(page.locator('.block-reference-count.is-active')).toHaveCount(1)
    await page.evaluate(() => {
                                const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; inPage(document.querySelector<HTMLElement>('.app-main')).scrollTop = 600 })
    await page.waitForTimeout(300)
    // The offset as the tab is left: the panel just opened may still settle it a few px.
    const scrollTop = () => page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return Math.round(inPage(document.querySelector<HTMLElement>('.app-main')).scrollTop) })
    const left = await scrollTop()
    expect(left).toBeGreaterThan(500)

    // File › New Tab, to a node in the Library: Home's page unmounts.
    await app.evaluate(({ Menu }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const find = (items: Electron.MenuItem[]): Electron.MenuItem | null => {
        for (const i of items) {
          if (i.label === 'New Tab') return i
          if (i.submenu) { const f = find(i.submenu.items); if (f) return f }
        }
        return null
      }
      const item = inPage(find(inPage(Menu.getApplicationMenu()).items))
      item.click.call(item)
    })
    await expect(page.locator('.global-search-modal')).toBeVisible()
    await page.keyboard.type('far node')
    await expect(page.locator('.global-search-modal')).toContainText('far node')
    await page.keyboard.press('Enter')
    await expect(page.locator('.hoist-title')).toHaveText('far node')

    const first = present(await page.locator('.titlebar-tab').first().boundingBox())
    await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2)
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(editorWithText(page, "alpha's child")).toBeVisible()
    await expect(page.locator('.block-reference-count.is-active')).toHaveCount(1)
    await expect.poll(scrollTop).toBe(left)
  } finally {
    await ws.close()
  }
})

// A tab's motion (design-system D73, motion rules 4 to 6): a tab that comes
// fades in, one that goes fades out while the tabs after it move up at once.
test('a tab fades in as it comes, and the tabs after a closed one move up as it fades', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    // Each tab's opacity and left edge on every frame for `ms`.
    const frames = (ms: number) => page.evaluate((ms) => new Promise<Array<Array<[number, number]>>>((resolve) => {
      const out: Array<Array<[number, number]>> = []
      const end = performance.now() + ms
      const tick = () => {
        out.push([...document.querySelectorAll<HTMLElement>('.titlebar-tab')].map((e) => [+getComputedStyle(e).opacity, Math.round(e.getBoundingClientRect().x)]))
        if (performance.now() < end) requestAnimationFrame(tick)
        else resolve(out)
      }
      requestAnimationFrame(tick)
    }), ms)

    // Back on Home's tab, whose Notes opens the third, after it.
    await page.keyboard.press('Control+Tab')
    await expect(editorWithText(page, 'Notes')).toBeVisible()
    await page.waitForTimeout(400)
    let sampled = frames(600)
    await editorWithText(page, 'Notes').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    // Three tabs, the new one after Home: on some frame it is part-way in.
    expect((await sampled).some((f) => f.length === 3 && present(f[1])[0] > 0.05 && present(f[1])[0] < 0.95)).toBe(true)
    await expect(tabs(page)).toHaveText(['Notebook', 'Notes', 'Project'])

    const last = present(await page.locator('.titlebar-tab').nth(2).boundingBox()).x
    sampled = frames(500)
    await page.locator('.titlebar-tab').nth(1).locator('.titlebar-tab-close').click({ force: true })
    // While Notes fades, Project is already on its way left.
    expect((await sampled).some((f) => f.length === 3 && present(f[1])[0] < 0.9 && present(f[1])[0] > 0 && present(f[2])[1] < last - 2)).toBe(true)
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
  } finally {
    await ws.close()
  }
})

// A tab drags to a new place (TASKS.md, App & settings, 2026-10-18): the
// others move aside as it passes, the order holds after the drop, and the
// press that dragged shows nothing; a click still does.
test('a tab drags to a new place, and the drag is no click', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    for (const name of ['Project', 'Notes']) {
      await editorWithText(page, name).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
      await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText(name)
      await page.locator('.titlebar-tab', { hasText: 'Notebook' }).click()
      await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notebook')
    }
    await expect(tabs(page)).toHaveText(['Notebook', 'Notes', 'Project'])
    // Notes opened before Project, which slides right into its place: measured
    // mid-slide, Project's box lay over Notes, and the press dragged Notes
    // (one run in two, in a batch).
    await expect
      .poll(() => page.locator('.titlebar-tab').evaluateAll((els) => els.every((el) => getComputedStyle(el).transform === 'none')))
      .toBe(true)

    // Project, pressed and dragged past Home: first.
    const project = present(await page.locator('.titlebar-tab', { hasText: 'Project' }).boundingBox())
    const home = present(await page.locator('.titlebar-tab', { hasText: 'Notebook' }).boundingBox())
    await page.mouse.move(project.x + project.width / 2, project.y + project.height / 2)
    await page.mouse.down()
    await page.mouse.move(home.x + 4, home.y + home.height / 2, { steps: 20 })
    await expect(tabs(page)).toHaveText(['Project', 'Notebook', 'Notes'])
    await page.mouse.up()
    await page.waitForTimeout(400)
    await expect(tabs(page)).toHaveText(['Project', 'Notebook', 'Notes'])
    // The drag showed nothing: Home is still the tab shown.
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notebook')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    // Ctrl+Tab follows the new order, and a click still shows a tab.
    await page.keyboard.press('Control+Tab')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notes')
    await page.locator('.titlebar-tab', { hasText: 'Project' }).click()
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
  } finally {
    await ws.close()
  }
})
