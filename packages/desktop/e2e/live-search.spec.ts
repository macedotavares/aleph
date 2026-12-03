// Live search results (docs/plans/live-search-results.md): a search node on
// screen runs again after any write, and a result changed from inside it
// stays until the user moves on.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const TASKS = 'ls000000-0000-4000-a000-000000000001'
const PLUMBING = 'ls000000-0000-4000-a000-000000000002'
const ROOFING = 'ls000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const query = (clause: string) => `:KIND: search\n:QUERY: {"filter":{"kind":"all","children":[${clause}]}}\n`

const HOME = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Open tasks
${drawer(TASKS, query('{"kind":"task","state":"todo"}'))}*** Plumbing
${drawer(PLUMBING, query('{"kind":"text","text":"plumber"}'))}*** Roofing
${drawer(ROOFING, query('{"kind":"text","text":"roofer"}'))}*** Project
**** TODO Draft the brief
**** DONE Book the room
*** Call the plumber
*** Pay the electrician
`

/** The search node's own item, row and results. */
const searchItem = (page: Page, title: string) =>
  page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) }).first()

async function open(page: Page, title: string) {
  await searchItem(page, title).locator('.outline-item-toggle').first().click()
  await expect(searchItem(page, title).locator('.search-setup-panel')).toBeVisible()
}

/** The titles listed under a search node, sorted. */
function results(page: Page, title: string): Promise<string[]> {
  return page.evaluate((own) => {
    const head = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === own)
    const item = head?.closest('.outline-item')
    const out: string[] = []
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      if (el === head || el.closest('.search-setup-panel')) continue
      const t = (el.textContent ?? '').trim()
      if (t && !out.includes(t)) out.push(t)
    }
    return out.sort()
  }, title)
}

/**
 * A row outside every search node, by its text. The search nodes sit first
 * under Home, so the last row with the text is the one outside them.
 */
const homeEditor = (page: Page, text: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).last()

test('a task unticked elsewhere on the screen joins an open-tasks search at once', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await open(page, 'Open tasks')
    await expect.poll(() => results(page, 'Open tasks')).toEqual(['Draft the brief'])

    const project = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Project$/ }) }).first()
    await project.locator('.outline-item-toggle').first().click()
    const book = project.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Book the room$/ }) }).first()
    await book.locator(':scope > .task-checkbox').click()
    await expect(book).not.toHaveClass(/is-task-done/)

    await expect.poll(() => results(page, 'Open tasks')).toEqual(['Book the room', 'Draft the brief'])
  } finally {
    await ws.close()
  }
})

test('a result ticked inside the search stays until the next click outside it', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await open(page, 'Open tasks')
    await expect.poll(() => results(page, 'Open tasks')).toEqual(['Draft the brief'])

    const draft = searchItem(page, 'Open tasks').locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Draft the brief$/ }) })
    await draft.locator(':scope > .task-checkbox').click()
    await expect(draft).toHaveClass(/is-task-done/)
    // Long past the refresh: it is held, struck through.
    await page.waitForTimeout(800)
    expect(await results(page, 'Open tasks')).toEqual(['Draft the brief'])

    // A click in its menu is neither inside nor out: taking the box off
    // keeps it held.
    await draft.click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Remove checkbox' }).click()
    await expect(draft.locator(':scope > .task-checkbox')).toHaveCount(0)
    await page.waitForTimeout(800)
    expect(await results(page, 'Open tasks')).toEqual(['Draft the brief'])

    await homeEditor(page, 'Pay the electrician').click()
    await expect.poll(() => results(page, 'Open tasks')).toEqual([])
  } finally {
    await ws.close()
  }
})

test('text typed outside a search adds a row at once; typed inside, it stays until you move on', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await open(page, 'Plumbing')
    await expect.poll(() => results(page, 'Plumbing')).toEqual(['Call the plumber'])

    // Outside the search: the row starts matching.
    await homeEditor(page, 'Pay the electrician').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' and the plumber')
    await expect.poll(() => results(page, 'Plumbing')).toEqual(['Call the plumber', 'Pay the electrician and the plumber'])

    // Inside the search: the row stops matching, and stays under the caret.
    const call = searchItem(page, 'Plumbing').locator('.block-editor-input', { hasText: /^Call the plumber$/ })
    await call.click()
    await page.keyboard.press('End')
    for (let i = 0; i < 'plumber'.length; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('roofer')
    await page.waitForTimeout(1000)
    expect(await results(page, 'Plumbing')).toEqual(['Call the roofer', 'Pay the electrician and the plumber'])

    // Moving on lets it go.
    await homeEditor(page, 'Project').click()
    await expect.poll(() => results(page, 'Plumbing')).toEqual(['Pay the electrician and the plumber'])
  } finally {
    await ws.close()
  }
})

test('a collapsed search node catches up once typing stops, and is current when opened', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Pinned, it shows the halo of hidden content only once it finds something.
    await page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Roofing$/ }) }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Pin to sidebar' }).click()
    const pinned = page.locator('.sidebar-outline .outline-item-row', { has: page.locator('.sidebar-row-name', { hasText: /^Roofing$/ }) })
    await expect(pinned).toBeVisible()
    const halo = pinned.locator('.outline-item-bullet[data-collapsed]')
    await expect(halo).toHaveCount(0)

    await homeEditor(page, 'Pay the electrician').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' and the roofer')
    await expect(halo).toHaveCount(1)

    await open(page, 'Roofing')
    await expect.poll(() => results(page, 'Roofing')).toEqual(['Pay the electrician and the roofer'])
  } finally {
    await ws.close()
  }
})

// A node on screen twice, a sidebar pin that is also a row on Home, ran its
// query twice after each write; it runs once (TASKS.md, Search, your answer
// of 2026-10-13). Since EA8 it reads again where a change set names it, open
// or collapsed: once for each naming, however many places show it. Counted
// at the main process, where every renderer call arrives on one channel and
// every change set leaves on another.
const PINNED = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${PLUMBING}][Plumbing]]
** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plumbing
${drawer(PLUMBING, query('{"kind":"text","text":"plumber"}'))}*** Call the plumber
`

test('a search node pinned and in the Notebook reads its results once for each change set naming it', async () => {
  // The change sets' check reads every list on screen again: it stays off
  // for a count of the reads the app makes.
  const ws = await launchWith(PINNED, { checkChanges: false })
  const { page, app } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.sidebar-row-name', { hasText: 'Plumbing' })).toBeVisible()
    await expect(searchItem(page, 'Plumbing')).toBeVisible()
    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers
      const inner = handlers.get('aleph:invoke')!
      const g = globalThis as unknown as { runs: string[] }
      g.runs = []
      handlers.set('aleph:invoke', (event: unknown, channel: string, args: { blockId?: string }) => {
        if (channel === 'execute_search_query') g.runs.push(args.blockId ?? '')
        return inner(event, channel, args)
      })
      // Calls made in one tick cross together.
      const many = handlers.get('aleph:invoke_many')!
      handlers.set('aleph:invoke_many', (event: unknown, calls: Array<[string, { blockId?: string }]>) => {
        for (const [channel, args] of calls) if (channel === 'execute_search_query') g.runs.push(args.blockId ?? '')
        return many(event, calls)
      })
    })
    await app.evaluate(({ BrowserWindow }, node) => {
      const g = globalThis as unknown as { named: number }
      g.named = 0
      for (const win of BrowserWindow.getAllWindows()) {
        const send = win.webContents.send.bind(win.webContents)
        win.webContents.send = (channel: string, ...args: unknown[]) => {
          if (channel === 'aleph:graph-changed' && (args[0] as { results?: string[] }).results?.includes(node)) g.named++
          send(channel, ...args)
        }
      }
    }, PLUMBING)
    const runs = () => app.evaluate(() => (globalThis as unknown as { runs: string[] }).runs.length)
    const named = () => app.evaluate(() => (globalThis as unknown as { named: number }).named)
    await homeEditor(page, 'Call the plumber').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' now', { delay: 30 })
    // Both are collapsed, and read again as the change sets name the node:
    // one read for each, shared by the two, where each read its own.
    await expect.poll(runs, { timeout: 5000 }).toBeGreaterThan(0)
    await page.waitForTimeout(2500)
    expect(await named()).toBeGreaterThan(0)
    expect(await runs()).toBeLessThanOrEqual(await named())
  } finally {
    await ws.close()
  }
})
