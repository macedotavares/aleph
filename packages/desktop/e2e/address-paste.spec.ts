// An `aleph://` address pasted into a row links the node it names (TASKS.md,
// Outliner, the answers of 2026-10-16 and 18): Cmd+V writes the mention,
// the node's name its label, or the selected text over a selection; Paste
// as Clones (Shift+Cmd+V) places a clone of the node where it places rows;
// Cmd+Z right after either leaves the address as text. A node the address
// no longer names leaves it an address.
//
// Paste as Clones is clicked in the Edit menu, as the OS does with its key:
// Playwright's keys reach the page alone.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-18 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'ap000000-0000-4000-a000-000000000001'
const GONE = 'ap000000-0000-4000-a000-0000000000ff'
const address = (id: string) => `aleph://id/${id}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Trips
${drawer('ap000000-0000-4000-a000-000000000006')}**** Lisbon trip
${drawer(TARGET)}*** see
${drawer('ap000000-0000-4000-a000-000000000002')}*** read this first
${drawer('ap000000-0000-4000-a000-000000000003')}*** plans
${drawer('ap000000-0000-4000-a000-000000000004')}*** 
${drawer('ap000000-0000-4000-a000-000000000005')}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
/** Home's part of the file: the Library follows it. */
const home = (dir: string) => present(org(dir).split('** Library')[0])
const editor = (page: Page, text: RegExp) => page.locator('.block-editor-input', { hasText: text }).first()
const texts = (page: Page) =>
  page.locator('.app-main .outline-item-row .block-editor-input').evaluateAll(els => els.map(el => (el.textContent ?? '').replace(/\u200b/g, '')))

async function clipboard(app: ElectronApplication, text: string): Promise<void> {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
}

/** A menu item's click, as the OS sends it for the item's key. */
async function clickMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, l) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === l) return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item) throw new Error(`no menu item ${l}`)
    item.click()
  }, label)
}

/** The caret at the end of the row whose text is `text`. */
async function caretAtEnd(page: Page, text: RegExp): Promise<void> {
  await editor(page, text).click()
  await page.keyboard.press('End')
  await editor(page, text).evaluate((el) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(range)
  })
}

test('Cmd+V of an address links the node by its name, and Cmd+Z leaves the address', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await caretAtEnd(page, /^see$/)
    await page.keyboard.type(' ')
    await clipboard(app, address(TARGET))
    await page.keyboard.press('ControlOrMeta+v')
    const see = editor(page, /^see /)
    await expect(see.locator(`.inline-link[data-link-id="${TARGET}"]`)).toHaveText('Lisbon trip')
    await expect.poll(() => org(ws.dir)).toContain(`*** see [[id:${TARGET}][Lisbon trip]]\n`)
    // Typing goes on after the link.
    await page.keyboard.type(' soon')
    await expect.poll(() => org(ws.dir)).toContain(`*** see [[id:${TARGET}][Lisbon trip]] soon\n`)
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(see).toHaveText(`see ${address(TARGET)}`)
    await expect(see.locator('.inline-link')).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toContain(`*** see ${address(TARGET)}\n`)
  } finally {
    await ws.close()
  }
})

test('an address over selected text links the text; one no node has stays an address', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const read = editor(page, /^read this first$/)
    await read.click()
    await read.evaluate((el) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const node = inPage(el.firstChild)
      const range = document.createRange()
      range.setStart(node, 'read '.length)
      range.setEnd(node, 'read this'.length)
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(range)
    })
    await clipboard(app, address(TARGET))
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => org(ws.dir)).toContain(`*** read [[id:${TARGET}][this]] first\n`)

    await caretAtEnd(page, /^plans$/)
    await page.keyboard.type(' ')
    await clipboard(app, address(GONE))
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => org(ws.dir)).toContain(`*** plans ${address(GONE)}\n`)
    await expect(editor(page, /^plans /).locator('.inline-link')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Shift+Cmd+V of an address makes a clone of the node, in an empty row or beside one, and Cmd+Z leaves the address', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await clipboard(app, address(TARGET))

    // Beside a row with text: a clone after it, the row's text as it was.
    await caretAtEnd(page, /^plans$/)
    await page.keyboard.type(' ')
    await clickMenu(app, 'Paste as Clones')
    await expect.poll(() => org(ws.dir)).toMatch(new RegExp(`\\*\\*\\* plans ?\\n\\*\\*\\* \\[\\[ref:${TARGET}\\]\\[Lisbon trip\\]\\]\\n`))
    await expect(editor(page, /^plans\s*$/)).toBeVisible()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain(`*** plans ${address(TARGET)}\n*** \n`)
    expect(org(ws.dir)).not.toContain(`[[ref:${TARGET}]`)

    // In the empty row: the clone takes its place.
    const empty = page.locator('.app-main .outline-item-row .block-editor-input').last()
    await empty.click()
    await clickMenu(app, 'Paste as Clones')
    await expect.poll(() => home(ws.dir)).toMatch(new RegExp(`\\*\\*\\* plans ${address(TARGET)}\\n\\*\\*\\* \\[\\[ref:${TARGET}\\]\\[Lisbon trip\\]\\]\\n$`))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => home(ws.dir)).toMatch(new RegExp(`\\*\\*\\* plans ${address(TARGET)}\\n\\*\\*\\* ${address(TARGET)}\\n$`))
    expect(await texts(page)).toEqual(['Trips', 'see', 'read this first', `plans ${address(TARGET)}`, address(TARGET)])
  } finally {
    await ws.close()
  }
})

// #1293: a Paste as Clones that lands no row (the node is under the empty
// row's parent already) leaves the row, with the address in it, and no undo
// step: Cmd+Z takes the step before.
test('a refused Shift+Cmd+V of an address into an empty row keeps the row and its address, and leaves no step', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    // A step of its own to come back to.
    await caretAtEnd(page, /^plans$/)
    await page.keyboard.type(' now')
    await expect.poll(() => home(ws.dir)).toContain('*** plans now\n')

    // `see` is under Home, as the empty row is: its clone cannot land there.
    const SEE = 'ap000000-0000-4000-a000-000000000002'
    await clipboard(app, address(SEE))
    const empty = page.locator('.app-main .outline-item-row .block-editor-input').last()
    await empty.click()
    await clickMenu(app, 'Paste as Clones')
    await expect.poll(async () => (await texts(page)).at(-1)).toBe(address(SEE))
    await expect.poll(() => home(ws.dir)).toMatch(new RegExp(`\\*\\*\\* plans now\\n\\*\\*\\* ${address(SEE)}\\n$`))
    expect(org(ws.dir)).not.toContain(`[[ref:${SEE}]`)
    expect(await texts(page)).toHaveLength(5)

    // The paste left no step: the first Cmd+Z takes the address the window wrote
    // into the row (the row stays), the second the typing before it. A step that
    // undid nothing would have taken the first.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => home(ws.dir)).toMatch(/\*\*\* plans now\n\*\*\* ?\n$/)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => home(ws.dir)).toMatch(/\*\*\* plans\n\*\*\* ?\n$/)
    expect(await texts(page)).toHaveLength(5)
  } finally {
    await ws.close()
  }
})
