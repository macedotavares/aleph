// A page's own buttons (#2214, #2271): Add icon, Add cover and View stand at
// the right end of the path's line, above the title, at every width, so the
// title has the page's whole width. A day's View stands there too.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'
import { runAction } from './typewriter-pages.js'
import { elementInk, textInk } from './ink.js'

const id = (n: number) => `nt000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const LONG = id(1)
const ICON = id(2)
const COVER = id(3)
const BOTH = id(4)
const SHORT = id(5)
const WORD = id(6)
const COAST = id(7)
const VISITS = id(8)
const OFFICE = id(9)
const DEEP = id(10)
const HELD = id(11)
const FRAMED = id(12)
const DRESSED = id(13)

// Held by the Library alone, so a jump to them opens with no path.
const HELD_TITLE = 'Gannet colonies counted from the cliff path in early summer'
const FRAMED_TITLE = 'Puffin burrows mapped along the western slope'

const LONG_TITLE = 'Tide tables for the long walk round the northern headland and back'
const WORD_TITLE = 'Antidisestablishmentarianismantidisestablishmentarianism'

// PNG of one colour, 1×1.
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const page_ = (level: number, title: string, at: string, extra = '') => `${'*'.repeat(level)} ${title}\n${drawer(at, extra)}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${page_(3, `See [[id:${LONG}][the tides]]`, id(21))}${page_(3, LONG_TITLE, LONG)}${page_(4, 'Ask the harbour office', id(20))}${page_(3, 'A lighthouse keeper keeps a long log', ICON, ':ICON: 🏮\n')}${page_(3, 'A ferry timetable worth pinning up', COVER, ':COVER: [[file:assets/sea.png]]\n')}${page_(3, 'A beacon and its weathered keepers', BOTH, ':ICON: 🏮\n:COVER: [[file:assets/sea.png]]\n')}${page_(3, 'Tides', SHORT)}${page_(3, WORD_TITLE, WORD)}${page_(3, 'NORTH COAST', COAST)}${page_(4, 'Autumn visits and the notes taken on them', VISITS)}${page_(5, 'Things the harbour office told us', OFFICE)}${page_(6, LONG_TITLE, DEEP)}*** Kittiwakes on the sea stacks  :coast:
${drawer(DRESSED, ':ALIASES: Cliff gulls\n')}Counted from the far bench.
**** A nest on the lowest ledge
${drawer(id(22))}** Library
${drawer('00000000-0000-0000-0000-000000000002')}${page_(3, HELD_TITLE, HELD)}${page_(3, FRAMED_TITLE, FRAMED, ':COVER: [[file:assets/sea.png]]\n')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`

const SIDEBAR = 220
const MAIN = '.app-main:not(.app-main--side)'

/** The window at which the main column is `column` px wide, beside the sidebar's default width. */
async function columnOf(ws: Workspace, column: number): Promise<void> {
  const to = SIDEBAR + column
  await ws.app.evaluate(({ BrowserWindow }, w) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(w, 1600)
  }, to)
  await expect.poll(() => ws.page.evaluate(() => window.innerWidth)).toBe(to)
  await ws.page.waitForTimeout(600)
}

async function open(): Promise<Workspace> {
  const ws = await launchWith(ORG)
  mkdirSync(join(ws.dir, 'assets'), { recursive: true })
  writeFileSync(join(ws.dir, 'assets', 'sea.png'), Buffer.from(PIXEL, 'base64'))
  await gotoSection(ws.page, 'Notebook')
  return ws
}

/** The Notebook's own list: the section keeps its last page, so Back leaves it. */
async function top(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  const title = page.locator(`${MAIN} .hoist-title-wrapper`)
  for (let i = 0; i < 8 && (await title.count()) > 0; i++) {
    await page.keyboard.press('ControlOrMeta+[')
    await page.waitForTimeout(700)
    await gotoSection(page, 'Notebook')
  }
  await expect(title).toHaveCount(0)
}

/** `ids`, walked down by their bullets from the Notebook, so the page has its path. */
async function walk(page: Page, ...ids: string[]): Promise<void> {
  await top(page)
  for (const at of ids) await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${at}"] .outline-item-bullet`).first().dblclick()
  await expect(page.locator(`${MAIN} .hoist-title-wrapper`)).toHaveCount(1)
  await page.waitForTimeout(600)
}

/** A jump by Cmd+F: it walks no path. */
async function jumpTo(page: Page, query: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+f')
  await page.locator('.global-search-input').fill(query)
  await expect(page.locator('.global-search-item').first()).toContainText(query)
  await page.keyboard.press('Enter')
  await expect(page.locator(`${MAIN} .hoist-title`)).toContainText(query)
}

const COLUMNS = [SIDEBAR, 300, 640, 880]

/** The page's title and buttons, in `of`'s column. */
const measure = (page: Page, of = MAIN) =>
  page.evaluate((selector) => {
    const main = document.querySelector<HTMLElement>(selector)
    const wrapper = main?.querySelector<HTMLElement>('.hoist-title-wrapper')
    const morph = wrapper?.querySelector<HTMLElement>(':scope > .hoist-title-morph')
    const title = wrapper?.querySelector<HTMLElement>('.hoist-title')
    if (!main || !wrapper || !morph || !title) throw new Error('no title')
    const rect = (el: Element | null | undefined) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return {
        x: Math.round(b.x * 100) / 100,
        y: Math.round(b.y * 100) / 100,
        w: Math.round(b.width * 100) / 100,
        h: Math.round(b.height * 100) / 100,
        r: Math.round(b.right * 100) / 100,
        b: Math.round(b.bottom * 100) / 100,
      }
    }
    const range = document.createRange()
    range.selectNodeContents(title)
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
    const hit = [...wrapper.querySelectorAll<HTMLElement>(':scope > .page-view-button, :scope > .page-title-adds button')].map((b) => {
      const box = b.getBoundingClientRect()
      return b.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    return {
      page: rect(wrapper),
      morph: rect(morph),
      title: rect(title),
      lines,
      view: rect(wrapper.querySelector(':scope > .page-view-button')),
      adds: rect(wrapper.querySelector(':scope > .page-title-adds')),
      trail: rect(main.querySelector('.sticky-trail')),
      crumbs: rect(main.querySelector('.sticky-trail > .crumbs')),
      lastCrumb: rect([...main.querySelectorAll('.sticky-trail .crumb')].at(-1)),
      row: rect(main.querySelector('.outline-item-row')),
      sideways: main.scrollWidth - main.clientWidth,
      hit,
    }
  }, of)

async function shoot(page: Page, name: string): Promise<void> {
  const shots = process.env['E2E_SHOTS']
  if (shots === undefined) return
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme })
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t)
    }, theme)
    // Over the title's foot, where no icon's tooltip comes up.
    if (!name.endsWith('stuck')) {
      const box = present(await page.locator(`${MAIN} :is(.hoist-title-wrapper, .section-title-wrapper)`).first().boundingBox())
      await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4)
    }
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots, `${name}-${theme}.png`) })
  }
}

const PAGES: Array<[string, string[], number]> = [
  // name, walk, buttons
  ['plain', [LONG], 3],
  ['icon', [ICON], 2],
  ['cover', [COVER], 2],
  ['both', [BOTH], 1],
  ['short', [SHORT], 3],
  ['word', [WORD], 3],
  ['deep', [COAST, VISITS, OFFICE, DEEP], 3],
]

/** The buttons centred on the line at `centre`, over the title, and past the path's end. */
function onTheLine(at: Awaited<ReturnType<typeof measure>>, centre: number, buttons: number): void {
  expect(at.hit).toEqual(Array(buttons).fill(true))
  expect(at.sideways).toBe(0)
  for (const b of [at.view, at.adds]) {
    if (b === null || b.w === 0) continue
    expect(b.y + b.h / 2).toBeCloseTo(centre, 0)
    expect(b.b).toBeLessThanOrEqual(present(at.title).y + 2.5)
    expect(b.r).toBeLessThanOrEqual(present(at.page).r + 0.5)
    if (at.lastCrumb !== null) expect(present(at.crumbs).r).toBeLessThanOrEqual(b.x)
  }
}

test('at every width the title takes the page’s width and the buttons stand on the line above it', async () => {
  test.setTimeout(240_000)
  const ws = await open()
  const { page } = ws
  try {
    for (const column of COLUMNS) {
      await columnOf(ws, column)
      for (const [name, path, buttons] of PAGES) {
        await walk(page, ...path)
        const at = await measure(page)
        console.log(column, name, JSON.stringify(at))
        await shoot(page, `${column}-${name}`)
        // The title has the page's width to wrap in; a short one is as wide as its words.
        expect(present(at.morph).r).toBeLessThanOrEqual(present(at.page).r + 0.5)
        if (at.lines > 1) expect(present(at.morph).w).toBeGreaterThanOrEqual(present(at.page).w - 2)
        const trail = present(at.trail)
        onTheLine(at, trail.y + trail.h / 2, buttons)
      }
      // A node the Library holds, jumped to, has no path: the line is the
      // buttons' own, under the cover where it has one.
      for (const [name, title, buttons] of [
        ['held', HELD_TITLE, 3],
        ['framed', FRAMED_TITLE, 2],
      ] as const) {
        await top(page)
        await jumpTo(page, title)
        await page.waitForTimeout(600)
        await expect(page.locator(`${MAIN} .sticky-trail .crumb`)).toHaveCount(0)
        const at = await measure(page)
        console.log(column, name, JSON.stringify(at))
        await shoot(page, `${column}-no-path-${name}`)
        const trail = present(at.trail)
        expect(trail.h).toBe(28)
        onTheLine(at, trail.y + 14, buttons)
        // On paper, which prints no buttons, the page has no line for them.
        await page.emulateMedia({ media: 'print' })
        await expect(page.locator(`${MAIN} .sticky-trail`)).toHaveCSS('height', '0px')
        await page.emulateMedia({ media: 'screen' })
      }
    }
  } finally {
    await ws.close()
  }
})

test('the buttons show under the pointer on the title, on the path’s line and on the way between', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      for (const where of ['with a path', 'with none'] as const) {
        if (where === 'with a path') await walk(page, LONG)
        else {
          await top(page)
          await jumpTo(page, HELD_TITLE)
          await page.waitForTimeout(600)
        }
        const view = page.locator(`${MAIN} .hoist-title-wrapper > .page-view-button`)
        const button = present(await view.boundingBox())
        const title = present(await page.locator(`${MAIN} .hoist-title`).boundingBox())
        const line = present(await page.locator(`${MAIN} .sticky-trail`).boundingBox())
        const shownAt = async (x: number, y: number, opacity: string) => {
          await page.mouse.move(x, y)
          await page.waitForTimeout(250)
          await expect(view).toHaveCSS('opacity', opacity, { timeout: 1000 })
        }
        await shownAt(title.x + 5, title.y + title.height + 120, '0')
        // Up from the title to the button, every few pixels.
        for (let y = title.y + 10; y > button.y + button.height / 2; y -= 4) await shownAt(button.x + button.width / 2, y, '1')
        // Along the path's line, from its start to the buttons.
        for (const x of [line.x + 4, line.x + line.width / 3, button.x - 40, button.x + button.width / 2]) {
          await shownAt(x, line.y + line.height / 2, '1')
        }
      }
    }
  } finally {
    await ws.close()
  }
})

test('the stop before a page’s title is its buttons, and before them its path', async () => {
  const ws = await open()
  const { page } = ws
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.classList[0] ?? '')
  const press = async (key: string, times: number) => {
    const seen: string[] = []
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(key)
      seen.push(await focused())
    }
    return seen
  }
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      await walk(page, LONG)
      await page.locator(`${MAIN} .hoist-title`).focus()
      expect(await press('Shift+Tab', 4)).toEqual(['View', 'Add cover', 'Add icon', 'crumb'])
      expect(await press('Tab', 4)).toEqual(['Add icon', 'Add cover', 'View', 'hoist-title'])
      // Focus shows them.
      await press('Shift+Tab', 1)
      await expect(page.locator(`${MAIN} .page-view-button`)).toHaveCSS('opacity', '1')
    }
  } finally {
    await ws.close()
  }
})

test('a stuck trail takes its whole line back, over the buttons that scrolled past', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      await walk(page, COAST, VISITS)
      await ws.app.evaluate(({ BrowserWindow }, w) => {
        BrowserWindow.getAllWindows()[0]?.setContentSize(w, 260)
      }, SIDEBAR + column)
      await page.locator(MAIN).evaluate((el) => {
        el.scrollTop = 200
      })
      const trail = page.locator(`${MAIN} .sticky-trail`)
      await expect(trail).toHaveAttribute('data-stuck', 'true')
      await page.waitForTimeout(300)
      await shoot(page, `${column}-stuck`)
      const at = await trail.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const crumbs = el.querySelector('.crumbs')?.getBoundingClientRect()
        const hit = document.elementFromPoint(box.right - 16, box.top + box.height / 2)
        return { trail: box.width, crumbs: crumbs?.width ?? 0, onButton: hit?.closest('.page-view-button, .page-title-adds') != null }
      })
      console.log('stuck', JSON.stringify(at))
      // The crumbs reach 4px past the trail's left edge, for a focus ring.
      expect(at.crumbs).toBeGreaterThanOrEqual(at.trail)
      expect(at.onButton).toBe(false)
    }
  } finally {
    await ws.close()
  }
})

test('a side pane stands its page’s buttons on its path’s line', async () => {
  const ws = await open()
  const { page } = ws
  try {
    await ws.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1100, 700)
    })
    await rowOf(page, LONG).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    const pane = '.side-pane .app-main'
    for (const width of ['320px', '520px']) {
      await page.evaluate((w) => {
        document.documentElement.style.setProperty('--side-pane-kept', w)
      }, width)
      await expect(page.locator(`${pane} .hoist-title`)).toBeVisible()
      await page.waitForTimeout(600)
      const at = await measure(page, pane)
      console.log('pane', width, JSON.stringify(at))
      const trail = present(at.trail)
      onTheLine(at, trail.y + trail.h / 2, 3)
      expect(present(at.morph).w).toBeGreaterThanOrEqual(present(at.page).w - 2)
      const shots = process.env['E2E_SHOTS']
      if (shots !== undefined) {
        await page.locator(`${pane} .hoist-title-wrapper`).hover()
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(shots, `pane-${width}.png`) })
      }
    }
  } finally {
    await ws.close()
  }
})

test('the emoji panel and the View options open from the moved buttons', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      await walk(page, LONG)
      const add = page.locator(`${MAIN} .page-add-icon`)
      await page.locator(`${MAIN} .hoist-title`).hover()
      const from = present(await add.boundingBox())
      await add.click()
      const panel = page.locator('.emoji-panel.is-drawn')
      await expect(panel).toBeVisible()
      await page.waitForTimeout(600)
      const box = present(await panel.boundingBox())
      console.log(column, 'emoji panel', JSON.stringify(box), 'button', JSON.stringify(from))
      // Under its button, or over it, never across it, and inside the window.
      expect(box.y >= from.y + from.height || box.y + box.height <= from.y).toBe(true)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth))
      await shoot(page, `${column}-emoji-panel`)
      await page.keyboard.press('Escape')
      await expect(page.locator('.emoji-panel')).toHaveCount(0)

      await page.locator(`${MAIN} .hoist-title`).hover()
      await page.locator(`${MAIN} .page-view-button`).click()
      const options = page.locator(`${MAIN} .page-view-options .view-panel`)
      await expect(options).toBeVisible()
      await page.waitForTimeout(600)
      const card = present(await options.boundingBox())
      const title = present(await page.locator(`${MAIN} .hoist-title-wrapper`).boundingBox())
      expect(card.y).toBeGreaterThanOrEqual(title.y + title.height - 1)
      await shoot(page, `${column}-view-options`)
      await page.locator(`${MAIN} .page-view-button`).click()
      await expect(options).toHaveCount(0)
    }
  } finally {
    await ws.close()
  }
})

test('a page with tags, other names and a note, its past version and writing mode', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      await walk(page, DRESSED)
      await expect(page.locator(`${MAIN} .hoist-title-also`)).toBeVisible()
      await expect(page.locator(`${MAIN} .hoist-title-wrapper .block-note`)).toBeVisible()
      await expect(page.locator(`${MAIN} .hoist-title-tags`)).toBeVisible()
      const at = await measure(page)
      const trail = present(at.trail)
      onTheLine(at, trail.y + trail.h / 2, 3)
      await shoot(page, `${column}-dressed`)

      // A past version keeps View alone, on the line.
      await page.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
      await expect(page.locator('.history-bar')).toBeVisible()
      await page.waitForTimeout(600)
      await expect(page.locator(`${MAIN} .page-title-adds`)).toHaveCount(0)
      const past = await measure(page)
      const pastTrail = present(past.trail)
      onTheLine(past, pastTrail.y + pastTrail.h / 2, 1)
      await shoot(page, `${column}-past`)
      await page.locator('.history-bar .btn', { hasText: 'Close' }).click()
      await expect(page.locator('.history-bar')).toHaveCount(0)

      // Writing mode has no buttons and no line for them.
      await top(page)
      await jumpTo(page, HELD_TITLE)
      await runAction(page, 'Start writing mode')
      await expect(page.locator(`${MAIN} .page-view-button, ${MAIN} .page-title-adds, ${MAIN} .sticky-trail`)).toHaveCount(0)
      await page.waitForTimeout(600)
      const writing = await measure(page)
      expect(present(writing.title).y).toBe(present(writing.page).y)
      await shoot(page, `${column}-writing`)
      await runAction(page, 'Leave writing mode')
    }
  } finally {
    await ws.close()
  }
})

test('a day’s View stands on its path’s line; the Notebook’s own, with no line above it, stays beside its title', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 640, 880]) {
      await columnOf(ws, column)
      await gotoSection(page, 'Calendar')
      const view = page.locator(`${MAIN} .section-title-wrapper > .page-view-button`)
      await expect(view).toBeVisible()
      await page.waitForTimeout(600)
      const button = present(await view.boundingBox())
      const trail = present(await page.locator(`${MAIN} .sticky-trail`).boundingBox())
      expect(button.y + button.height / 2).toBeCloseTo(trail.y + trail.height / 2, 0)
      const crumbs = present(await page.locator(`${MAIN} .sticky-trail > .crumbs`).boundingBox())
      expect(crumbs.x + crumbs.width).toBeLessThanOrEqual(button.x)
      await page.locator(`${MAIN} .section-title`).hover()
      await expect(view).toHaveCSS('opacity', '1')
      await view.click()
      await expect(page.locator(`${MAIN} .page-view-options .view-panel`)).toBeVisible()
      await view.click()
      await expect(page.locator(`${MAIN} .page-view-options .view-panel`)).toHaveCount(0)
      await shoot(page, `${column}-day`)

      await top(page)
      await page.waitForTimeout(400)
      const own = present(await view.boundingBox())
      const title = present(await page.locator(`${MAIN} .section-title`).boundingBox())
      expect(own.y).toBeGreaterThanOrEqual(title.y - 4)
      expect(own.x).toBeGreaterThanOrEqual(title.x + title.width - 1)
      await shoot(page, `${column}-notebook`)
    }
  } finally {
    await ws.close()
  }
})

for (const scale of [2, 1]) {
  test(`the buttons’ icons are centred on the crumbs’ line, at ${scale}×`, async () => {
    const ws = await launchWith(ORG, { switches: [`--force-device-scale-factor=${scale}`] })
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      for (const column of [SIDEBAR, 880]) {
        await columnOf(ws, column)
        for (const where of ['with a path', 'with none'] as const) {
          if (where === 'with a path') await walk(page, COAST, VISITS)
          else {
            await top(page)
            await jumpTo(page, HELD_TITLE)
            await page.waitForTimeout(600)
          }
          for (const theme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme: theme })
            await page.evaluate((t) => {
              document.documentElement.setAttribute('data-theme', t)
            }, theme)
            await page.locator(`${MAIN} .hoist-title-wrapper`).hover({ position: { x: 5, y: 5 } })
            await page.waitForTimeout(300)
            const trail = present(await page.locator(`${MAIN} .sticky-trail`).boundingBox())
            const line = trail.y + trail.height / 2
            const report: string[] = []
            for (const button of await page.locator(`${MAIN} .hoist-title-wrapper :is(.page-view-button, .page-title-adds button)`).all()) {
              const ink = await elementInk(page, button.locator('.icon'), 1)
              const off = (ink.top + ink.bottom) / 2 - line
              report.push(`${(await button.getAttribute('aria-label')) ?? ''} ${off.toFixed(2)}`)
              expect(Math.abs(off), `${theme} ${report.join(', ')}`).toBeLessThanOrEqual(0.75)
            }
            console.log(scale, theme, where, 'icons off the line', report.join(', '))
            if (where === 'with none') continue
            const crumb = page.locator(`${MAIN} .sticky-trail .crumb`).last()
            const words = await textInk(page, crumb, (await crumb.innerText()).trim().slice(0, 2))
            console.log(scale, theme, 'crumb capitals off the line', ((words.top + words.bottom) / 2 - line).toFixed(2))
          }
        }
      }
    } finally {
      await ws.close()
    }
  })
}

test('a page’s title flies from its row and lands where it rests', async () => {
  const ws = await open()
  const { page } = ws
  try {
    for (const column of [SIDEBAR, 880]) {
      await columnOf(ws, column)
      for (const [name, jump] of [
        ['walked', false],
        ['jumped to, with no path', true],
      ] as const) {
        await top(page)
        await page.waitForTimeout(600)
        const row = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${LONG}"]`).first()
        const from = present(await row.locator('.block-editor-input').first().boundingBox())
        // Sampling starts before the click and runs for 90 frames with a title.
        const sampled = page.evaluate(
          () =>
            new Promise<Array<{ x: number; y: number }>>((done) => {
              const frames: Array<{ x: number; y: number }> = []
              const tick = () => {
                const title = document.querySelector('.app-main:not(.app-main--side) .hoist-title')
                if (title) {
                  const range = document.createRange()
                  range.selectNodeContents(title)
                  const r = range.getClientRects()[0]
                  if (r) frames.push({ x: r.x, y: r.y })
                }
                if (frames.length < 90) requestAnimationFrame(tick)
                else done(frames)
              }
              requestAnimationFrame(tick)
            }),
        )
        if (jump) await jumpTo(page, HELD_TITLE)
        else await row.locator('.outline-item-bullet').first().dblclick()
        const frames = await sampled
        await page.waitForTimeout(600)
        const at = await measure(page)
        await expect(page.locator(`${MAIN} .hoist-title`)).toContainText(jump ? HELD_TITLE : LONG_TITLE)
        const rest = present(frames.at(-1))
        console.log(name, 'row', JSON.stringify(from), 'first', JSON.stringify(frames[0]), 'last', JSON.stringify(rest), 'title', JSON.stringify(at.title))
        expect(Math.abs(rest.x - present(at.title).x)).toBeLessThan(2)
        expect(Math.abs(rest.y - present(at.title).y)).toBeLessThan(8)
        expect(Math.abs(present(frames[0]).y - (jump ? rest.y : from.y))).toBeLessThan(8)
      }
    }
  } finally {
    await ws.close()
  }
})
