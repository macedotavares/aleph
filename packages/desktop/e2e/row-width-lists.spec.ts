// A node's text keeps its row's whole width (#2214): in Unlinked mentions,
// Related and the weekly review, the button or the words stand on the line
// over the row, beside its path, and a page's title has no button beside
// it. Held at a 640 px window and at the least column.

import { expect, test, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { elementInk, textInk, type Ink } from './ink.js'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { drawer, madeAt } from '../test-support/org-headings.js'

/** The sidebar's width, and the least a page's column is given (#2242). */
const SIDEBAR = 220
const WINDOWS = [640, SIDEBAR + 220]

const id = (n: number) => `rw000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const PAGE = id(1)
const DISHES = id(10)
const NAMING = id(14)

const PAGE_TITLE = 'Receitas de peixe'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${PAGE_TITLE}
${drawer(PAGE)}**** Bacalhau com natas, no forno
${drawer(id(2))}**** Sardinhas assadas no carvão
${drawer(id(3))}** Elsewhere
${drawer(id(6))}*** Bacalhau à Brás e sardinhas grelhadas: os pratos de peixe da casa
${drawer(DISHES)}*** Mais receitas de peixe: bacalhau com grão e sardinhas fritas
${drawer(NAMING)}*** Reunião com a Marenor sobre a loja online
${drawer(id(11))}*** Estou estoirado, hoje deito-me cedo
${drawer(id(12))}`

async function widthOf(ws: Workspace, width: number): Promise<void> {
  await ws.app.evaluate(({ BrowserWindow }, w) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(w, 1400)
  }, width)
  await expect.poll(() => ws.page.evaluate(() => window.innerWidth)).toBe(width)
  await ws.page.waitForTimeout(600)
}

/**
 * The listed rows whose text something shares the width with: words or a
 * button beside it, or more than a mark and a count at its end.
 */
function squeezedRows(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    /** Two columns: a mark's, and the reference count's. */
    const COLUMNS = 64
    const out: string[] = []
    for (const row of document.querySelectorAll<HTMLElement>('.app-main .references-entry .outline-item-row')) {
      const cell = row.querySelector<HTMLElement>(':scope > .block-title-cell')
      if (cell === null || row.getClientRects().length === 0) continue
      const beside = [...row.children].filter(
        (el): el is HTMLElement =>
          el instanceof HTMLElement &&
          (cell.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
          el.getClientRects().length > 0 &&
          el.getBoundingClientRect().left >= cell.getBoundingClientRect().right - 1,
      )
      const words = beside.map((el) => el.innerText.trim()).filter((text) => /\p{L}/u.test(text))
      const taken = Math.round(row.getBoundingClientRect().right - cell.getBoundingClientRect().right)
      const name = cell.innerText.trim().slice(0, 40)
      if (words.length > 0) out.push(`${name}: “${words.join(' ')}” beside it`)
      else if (taken > COLUMNS) out.push(`${name}: ${String(taken)} px of its row`)
    }
    return out
  })
}

async function shoot(page: Page, name: string): Promise<void> {
  const shots = process.env['E2E_SHOTS']
  if (shots === undefined) return
  mkdirSync(shots, { recursive: true })
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t)
    }, theme)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots, `${name}-${theme}.png`) })
  }
}

/** The entry's button stands over its row, on the line its path is on, and level with it. */
async function overItsRow(page: Page, rowId: string, where: string): Promise<void> {
  const entry = page
    .locator('.app-main .references-entry')
    .filter({ has: page.locator(`.outline-item-row[data-row-block-id="${rowId}"]`) })
    .first()
  const button = entry.locator('.references-entry-link-button')
  const crumbs = entry.locator('.references-entry-about .crumbs--compact')
  await button.scrollIntoViewIfNeeded()
  const b = present(await button.boundingBox())
  const c = present(await crumbs.boundingBox())
  const row = present(await entry.locator(`.outline-item-row[data-row-block-id="${rowId}"]`).boundingBox())
  // The line is pulled 4 px towards the row, into the air over its text.
  expect(b.y + b.height, `${where}: the button ends over the row`).toBeLessThanOrEqual(row.y + 2)
  expect(c.x + c.width, `${where}: the path ends short of the button`).toBeLessThanOrEqual(b.x + 0.5)
  // A crumb with no room for its whole name ends in its own “…”, inside the path.
  const last = present(await crumbs.locator('.crumb-slot:not(.crumb-slot--folded) .crumb').last().boundingBox())
  expect(last.x + last.width, `${where}: the last crumb is cut short, never clipped`).toBeLessThanOrEqual(c.x + c.width + 0.5)
  expect(b.x + b.width, `${where}: the button ends with the row`).toBeLessThanOrEqual(row.x + row.width + 0.5)
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t)
    }, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const label = (await button.innerText()).trim()
    const words: Ink = await textInk(page, button, label.slice(0, 1))
    const crumb = crumbs.locator('.crumb').last()
    const text = (await crumb.innerText()).trim()
    const path = text === '' ? await elementInk(page, crumb.locator('.icon'), 1) : await textInk(page, crumb, text.slice(0, 1))
    const off = (words.top + words.bottom) / 2 - (path.top + path.bottom) / 2
    console.log(where, theme, 'button’s capital off the path’s', off.toFixed(2))
    expect(Math.abs(off), `${where} (${theme}): level with the path`).toBeLessThanOrEqual(0.75)
  }
}

/** The page's title takes the page's width, and its buttons stand over it. */
async function titleHasItsLine(page: Page, where: string): Promise<void> {
  // A 32 px button centred on a 28 px line reaches 2 px past it.
  const wrapper = page.locator('.app-main .hoist-title-wrapper')
  const title = present(await wrapper.locator('.hoist-title').boundingBox())
  await wrapper.hover()
  for (const button of await wrapper.locator('.page-view-button, .page-title-adds').all()) {
    const b = present(await button.boundingBox())
    expect(b.y + b.height, `${where}: a button over the title`).toBeLessThanOrEqual(title.y + 2.5)
  }
}

for (const scale of [2, 1]) {
  test(`Unlinked mentions and Related keep each row’s width, their buttons on the path’s line, at ${String(scale)}×`, async () => {
    test.setTimeout(300_000)
    const ws = await launchWith(ORG, scale === 1 ? { switches: ['--force-device-scale-factor=1'] } : {})
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText([PAGE_TITLE])
      const related = page.locator('.related-section .references-subsection')
      await expect(related.locator(`.outline-item-row[data-row-block-id="${DISHES}"]`)).toBeVisible({ timeout: 180_000 })
      const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
      await unlinked.locator('.disclosure-toggle, button').first().click()
      await expect(unlinked.locator(`.outline-item-row[data-row-block-id="${NAMING}"]`)).toBeVisible()

      for (const width of WINDOWS) {
        await widthOf(ws, width)
        await titleHasItsLine(page, `${String(width)} px`)
        await expect.poll(() => squeezedRows(page), { message: `${String(width)} px` }).toEqual([])
        await overItsRow(page, NAMING, `${String(width)} px, Unlinked mentions`)
        await overItsRow(page, DISHES, `${String(width)} px, Related`)
        await related.scrollIntoViewIfNeeded()
        await shoot(page, `rows-${String(width)}-lists-${String(scale)}x`)
      }

      // The button still acts from its new place.
      const entry = unlinked.locator('.references-entry').filter({ has: page.locator(`.outline-item-row[data-row-block-id="${NAMING}"]`) })
      await entry.locator('.references-entry-link-button', { hasText: 'Link this' }).click()
      await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${PAGE}][`)
    } finally {
      await ws.close()
    }
  })
}

const { drawer: old } = madeAt('[2026-08-20 Thu 09:00]')
const VISITED = 'Moving the allotment shed before the frost gets to the seed trays'
const WEEK = `* Root
${old('00000000-0000-0000-0000-000000000001')}** Home
${old('00000000-0000-0000-0000-000000000008')}*** ${VISITED}
${old(id(21))}**** Ask who has a trailer
${old(id(22))}`

/** Everything the log holds, done again a day earlier. */
function alsoYesterday(dir: string): Promise<void> {
  const root = join(dir, 'userdata', 'workspaces')
  const key = present(readdirSync(root).find((k) => existsSync(join(root, k, 'activity.db'))))
  const db = new DatabaseSync(join(root, key, 'activity.db'))
  try {
    db.exec('INSERT INTO activity_events (at, kind, block, page, detail) SELECT at - 86400000, kind, block, page, detail FROM activity_events')
  } finally {
    db.close()
  }
  return Promise.resolve()
}

test('the weekly review’s “on 2 days” stands over its row, which keeps its width', async () => {
  const ws = await launchWith(WEEK, { now: '2026-09-16T12:00:00' })
  try {
    await gotoSection(ws.page, 'Notebook')
    await ws.page
      .locator(`.outline-item-row[data-row-block-id="${id(21)}"] .outline-item-bullet`)
      .first()
      .dblclick()
    await expect(ws.page.locator('.hoist-title')).toHaveText([VISITED])
    // A visit counts from ten seconds on the page.
    await ws.page.waitForTimeout(12_000)
    const page = await ws.relaunch(() => alsoYesterday(ws.dir))
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('weekly review')
    await page.keyboard.press('Enter')
    const list = page.locator('.app-main .week-review-list[aria-label="Went back to"]')
    const note = list.locator('.references-entry-note')
    await expect(note).toHaveText('on 2 days')

    for (const width of WINDOWS) {
      await widthOf(ws, width)
      await note.scrollIntoViewIfNeeded()
      await expect.poll(() => squeezedRows(page), { message: `${String(width)} px` }).toEqual([])
      const cell = list.locator('.outline-item-row > .block-title-cell').first()
      // The words end over the row’s text, with air between, from pixels: their box may reach the row’s.
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => {
          document.documentElement.setAttribute('data-theme', t)
        }, theme)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(300)
        const said = await textInk(page, note, 'on 2 days')
        const gap = (await elementInk(page, cell, 0)).top - said.bottom
        console.log(`[ink] ${theme}, ${String(width)} px: ${gap.toFixed(2)} px between “on 2 days” and the row’s text`)
        expect(gap, `${String(width)} px (${theme}): the words end over the row’s text`).toBeGreaterThanOrEqual(1)
      }
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'light')
      })
      const text = present(await cell.boundingBox())
      // Their first letter stands over the row’s first.
      const first = await textInk(page, note, 'o')
      const under = await textInk(page, cell, 'M')
      expect(Math.abs(first.left - under.left), `${String(width)} px: the words start where the text does (${String(text.x)})`).toBeLessThanOrEqual(2)
      await shoot(page, `rows-${String(width)}-week`)
    }
  } finally {
    await ws.close()
  }
})
