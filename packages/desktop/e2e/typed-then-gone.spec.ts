// Text typed and followed at once by the app's quit, the window's close or a
// workspace switch is kept (backlog #2248). A row, a title, a note, a value
// and a search node's clause each save a pause after the last key, 250 or
// 300 ms, and nothing asked the window for what was still waiting. Each case
// types and goes with no wait, then reads the file with the app gone and the
// app opened again on it.

import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { SNAPSHOT_FILE } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'
import { lineEndKey } from './line-keys.js'
import { editorWithText, rowWithText } from './rows.js'
import { addClauseButton, openSearchNode } from './search-panel.js'
import { fieldOf, openDraftPane } from './value-cells.js'
import { gotoSection, launchWith, openFieldFromTray, VALUE_EDITING, type Workspace, workspaceText } from './workspace.js'

const { drawer } = madeAt('[2026-12-28 Mon 09:00]')
const GARDEN = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Water the
${drawer('d2248000-0000-4000-a000-000000000001')}*** Shed
${drawer('d2248000-0000-4000-a000-000000000002')}*** Seeds to find
:PROPERTIES:
:ID: d2248000-0000-4000-a000-000000000003
:CREATED: [2026-12-28 Mon 09:00]
:KIND: search
:END:
`

const file = (ws: Workspace) => workspaceText(ws.dir)

/** Types at the end of the Notebook's row `title`, with no wait after the last key. */
async function typeInRow(page: Page, title: string, text: string): Promise<void> {
  await gotoSection(page, 'Notebook')
  await editorWithText(page, title).click()
  await page.keyboard.press(lineEndKey)
  await page.keyboard.type(text)
}

/** A quit right after `type`, its text then in the file, and `shown` once the app opens again. Returns the phone's snapshot as the quit left it. */
async function typedThenQuit(org: string, type: (page: Page) => Promise<void>, kept: string, shown: (page: Page) => Promise<void>): Promise<string> {
  const ws = await launchWith(org)
  try {
    await type(ws.page)
    let written = ''
    let snapshot = ''
    const page = await ws.relaunch(() => {
      written = file(ws)
      snapshot = readFileSync(join(ws.dir, '.aleph', SNAPSHOT_FILE), 'utf8')
      return Promise.resolve()
    })
    expect(written).toContain(kept)
    await shown(page)
    return snapshot
  } finally {
    await ws.close()
  }
}

test('a row typed and quit at once keeps its text, and the phone has it', async () => {
  const snapshot = await typedThenQuit(
    GARDEN,
    (page) => typeInRow(page, 'Water the', ' beans'),
    '*** Water the beans\n',
    async (page) => {
      await gotoSection(page, 'Notebook')
      await expect(editorWithText(page, 'Water the beans')).toBeVisible()
    },
  )
  expect(snapshot).toContain('"Water the beans"')
})

test('a title typed and quit at once keeps its text', async () => {
  await typedThenQuit(
    GARDEN,
    async (page) => {
      await gotoSection(page, 'Notebook')
      await rowWithText(page, 'Shed').locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText(['Shed'])
      await page.locator('.hoist-title').click()
      await page.keyboard.press(lineEndKey)
      await page.keyboard.type(' roof')
    },
    '*** Shed roof\n',
    async (page) => {
      await expect(page.locator('.hoist-title')).toHaveText(['Shed roof'])
    },
  )
})

test('a note typed and quit at once keeps its text', async () => {
  await typedThenQuit(
    GARDEN,
    async (page) => {
      await typeInRow(page, 'Shed', '')
      await page.keyboard.press('Alt+Enter')
      await expect(rowWithText(page, 'Shed').locator('.block-note')).toBeFocused()
      await page.keyboard.type('the key is under the pot')
    },
    '\nthe key is under the pot\n',
    async (page) => {
      await gotoSection(page, 'Notebook')
      await expect(rowWithText(page, 'Shed').locator('.block-note')).toHaveValue('the key is under the pot')
    },
  )
})

test("a property's value typed and quit at once keeps its text", async () => {
  await typedThenQuit(
    VALUE_EDITING,
    async (page) => {
      await openDraftPane(page)
      await openFieldFromTray(page, 'Status')
      await fieldOf(page, 'status').locator('.outline-item-add-row').first().click()
      await expect(fieldOf(page, 'status').locator('.block-editor-input')).toBeFocused()
      await page.keyboard.type('planted')
    },
    'planted',
    async (page) => {
      await expect(fieldOf(page, 'status').locator('.block-editor-input').first()).toHaveText('planted')
    },
  )
})

test("a search node's clause typed and quit at once keeps its text", async () => {
  await typedThenQuit(
    GARDEN,
    async (page) => {
      await openSearchNode(page, 'Notebook', 'Seeds to find')
      await addClauseButton(page, '+ Text').click()
      await page.locator('.search-clause-row').last().locator('input').click()
      await page.keyboard.type('marrow')
    },
    'marrow',
    async (page) => {
      await openSearchNode(page, 'Notebook', 'Seeds to find')
      await expect(page.locator('.search-clause-row input').first()).toHaveValue('marrow')
    },
  )
})

test('a row typed as its window closes keeps its text', async () => {
  const ws = await launchWith(GARDEN)
  try {
    await typeInRow(ws.page, 'Water the', ' leeks')
    const closed = ws.page.waitForEvent('close')
    await ws.app.evaluate(({ BrowserWindow }) => {
      setImmediate(() => {
        BrowserWindow.getAllWindows()[0]?.close()
      })
    })
    await closed
    // The app may go on with no window, as on a Mac: the file has the text either way.
    await expect.poll(() => file(ws)).toContain('*** Water the leeks\n')
    const page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await expect(editorWithText(page, 'Water the leeks')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a row typed before a switch to another workspace keeps its text, in its own workspace', async () => {
  const ws = await launchWith(GARDEN)
  try {
    const other = join(ws.dir, 'userdata', 'other')
    mkdirSync(other)
    await typeInRow(ws.page, 'Water the', ' chard')
    await ws.page.evaluate((dir) => window.aleph.createWorkspace(`${dir}/Allotment`), other)
    await expect.poll(() => file(ws)).toContain('*** Water the chard\n')
    expect(workspaceText(join(other, 'Allotment'))).not.toContain('chard')
  } finally {
    await ws.close()
  }
})

test('a row typed right before Rebuild Index keeps its text', async () => {
  const ws = await launchWith(GARDEN)
  try {
    await typeInRow(ws.page, 'Water the', ' peas')
    const reloaded = ws.page.waitForEvent('load')
    await ws.app.evaluate(({ Menu }) => {
      const items = Menu.getApplicationMenu()?.items.flatMap((menu) => menu.submenu?.items ?? []) ?? []
      items.find((item) => item.label === 'Rebuild Index')?.click()
    })
    await reloaded
    await gotoSection(ws.page, 'Notebook')
    await expect(editorWithText(ws.page, 'Water the peas')).toBeVisible()
    expect(file(ws)).toContain('*** Water the peas\n')
  } finally {
    await ws.close()
  }
})

test('a row typed in a second window is kept by a quit at once', async () => {
  const ws = await launchWith(GARDEN)
  try {
    const opened = ws.app.waitForEvent('window')
    await ws.page.evaluate(() => window.aleph.newWindow?.())
    const second = await opened
    await second.waitForSelector('.sidebar-item-label')
    await typeInRow(ws.page, 'Shed', ' door')
    await typeInRow(second, 'Water the', ' sorrel')
    await ws.relaunch()
    expect(file(ws)).toContain('*** Shed door\n')
    expect(file(ws)).toContain('*** Water the sorrel\n')
  } finally {
    await ws.close()
  }
})

test('a window that hangs holds the quit for its limit alone', async () => {
  const ws = await launchWith(GARDEN)
  try {
    const child = ws.app.process()
    const ended = new Promise<void>((resolve) => {
      child.once('exit', () => {
        resolve()
      })
    })
    await ws.page.evaluate(() => {
      setTimeout(() => {
        const until = performance.now() + 60_000
        while (performance.now() < until) continue
      }, 0)
    })
    const from = performance.now()
    await ws.app.evaluate(({ app }) => {
      setImmediate(() => {
        app.quit()
      })
    })
    await ended
    const took = performance.now() - from
    console.log(`the quit past a hung window took ${Math.round(took)} ms`)
    // The hand-over's 2 s, the snapshot's 2 s at most, and the close.
    expect(took).toBeLessThan(10_000)
  } finally {
    await ws.close()
  }
})

test('a box ticked in a value and quit at once stays ticked', async () => {
  const ws = await launchWith(
    VALUE_EDITING.replace(':TYPE: free', ':TYPE: boolean').replace(':END:\n*** Anchor target', ':status: false\n:END:\n*** Anchor target'),
  )
  const box = (page: Page) => fieldOf(page, 'status').locator('.typed-editor-boolean-check')
  try {
    await openDraftPane(ws.page)
    await expect(box(ws.page)).not.toHaveClass(/is-done/)
    await box(ws.page).click()
    const page = await ws.relaunch()
    await expect(box(page)).toHaveClass(/is-done/)
  } finally {
    await ws.close()
  }
})

test('a quick capture typed and quit at once is still the draft', async () => {
  const ws = await launchWith(GARDEN)
  const openCapture = async (page: Page) => {
    const opened = ws.app.waitForEvent('window')
    await page.evaluate(() => window.aleph.openCapture())
    return (await opened).locator('.capture-window .block-editor-input')
  }
  try {
    const row = await openCapture(ws.page)
    await row.click()
    await row.page().keyboard.type('Ask for the ladder back')
    const page = await ws.relaunch()
    await expect(await openCapture(page)).toHaveText('Ask for the ladder back')
  } finally {
    await ws.close()
  }
})
