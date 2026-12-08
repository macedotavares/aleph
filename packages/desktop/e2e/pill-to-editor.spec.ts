// A row that stops being a pill gets its editor back with the text it has
// now. Found 2026-09-26: a row created empty, tagged (so the Library filed
// it and it became a pill) and untagged came back blank; its blur then saved
// the blank and trashed the node. The editor's seed was taken once, at the
// row's first mount, when the row was empty.
//
// Since 2026-09-27 a tagged node with one place outside the Library draws as
// the node (docs/plans/library-home-clones.md, D4), so tagging no longer
// makes a pill. Here a node typed into a new row is @-mentioned elsewhere,
// which makes both rows clones, and the mention goes: the typed row is the
// node's one place again, and goes from pill to editor.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HOME = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Pessoas
${drawer('pe000000-0000-4000-a000-000000000001', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["pessoa"]}]}}\n')}*** Otavio Sampaio  :pessoa:
${drawer('pe000000-0000-4000-a000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
`

/** Everything above the Library: Home's own rows. */
const homeOf = (ws: Workspace) => workspaceText(ws.dir).split('** Library')[0] ?? ''

const pessoas = (page: Page) =>
  page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Pessoas$/ }) }).first()

/** Ana's row in Home itself: the last one, below the search node. */
const anaInHome = (page: Page) =>
  page.locator('.outline-item-row[data-row-key]', { hasText: 'Ana Soares' }).last()

async function addAna(page: Page) {
  await gotoSection(page, 'Notebook')
  await page.locator('.outline-item-add-row').last().click()
  await page.waitForTimeout(400)
  await page.keyboard.type('Ana Soares #pessoa', { delay: 30 })
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1200)
}

/** Put the caret at the end of the focused editor's text, in its text node. */
async function caretToEnd(page: Page) {
  await page.waitForTimeout(200)
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let last: Text | null = null
    for (let n = walker.nextNode(); n; n = walker.nextNode()) last = n as Text
    const range = document.createRange()
    if (last) range.setStart(last, last.length)
    else range.selectNodeContents(el)
    range.collapse(true)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

async function removeTagIn(row: ReturnType<Page['locator']>) {
  const chip = row.locator('.block-tag').first()
  await chip.hover()
  // The cross grows in over the hover's motion (e2e/tag-chip-hover-motion.spec.ts): click it settled.
  await expect.poll(() => chip.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
  await row.getByLabel('Remove tag pessoa').click({ force: true })
}

// Carla is typed into a new row in Home, then @-mentioned under Notes.
const MENTION = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
`

test('a row that goes back from pill to editor keeps its text', async () => {
  const ws = await launchWith(MENTION)
  const { page } = ws
  const editorRow = (text: RegExp) =>
    page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: text }) })
  try {
    await gotoSection(page, 'Notebook')
    // Typed into a new row, so her editor starts empty.
    await page.locator('.outline-item-add-row').last().click()
    await page.waitForTimeout(400)
    await page.keyboard.type('Carla', { delay: 30 })

    await page.locator('.block-editor-input', { hasText: /^Notes$/ }).click()
    await caretToEnd(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    await page.keyboard.type('@Carl', { delay: 40 })
    // Until the results arrive, the one entry is "+ Create "Carl"".
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Carla')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    // Leaving the row makes the lone mention a clone.
    await page.locator('.section-title').click()
    await page.waitForTimeout(1000)
    // Both of her rows are clones while she is in two places.
    await expect(page.locator('.clone-pill', { hasText: /Carla/ })).toHaveCount(2)

    // Delete the mention: the row where she was typed is her one place again.
    await page
      .locator('.outline-item-row[data-row-key]:not([data-parent-block-id="00000000-0000-0000-0000-000000000008"])', {
        has: page.locator('.clone-pill', { hasText: /Carla/ }),
      })
      .first()
      .click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    await page.waitForTimeout(800)
    await expect(page.locator('.clone-pill')).toHaveCount(0)
    await expect(editorRow(/^Carla\s*$/)).toHaveCount(1)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)
    expect(homeOf(ws)).toMatch(/^\*\*\* Carla\s*$/m)
  } finally {
    await ws.close()
  }
})

test('removing a tag inside a search result leaves the node, and its row, intact', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await addAna(page)
    await pessoas(page).locator('.outline-item-toggle').first().click()
    const inSearch = pessoas(page).locator('.outline-item-row[data-row-key]', { hasText: 'Ana Soares' }).first()
    await removeTagIn(inSearch)
    // The row in Home follows: its text, and no tag.
    await expect(anaInHome(page).locator('.block-editor-input')).toHaveText(/^Ana Soares\s*$/)
    await expect(anaInHome(page).locator('.block-tag')).toHaveCount(0)
    // Moving on lets the search drop it; the node stays in Home.
    await page.locator('.block-editor-input', { hasText: /^Otavio Sampaio$/ }).last().click()
    await expect(pessoas(page).locator('.outline-item-row[data-row-key]', { hasText: 'Ana Soares' })).toHaveCount(0)
    await expect(anaInHome(page).locator('.block-editor-input')).toHaveText(/^Ana Soares\s*$/)
    await page.waitForTimeout(1500)
    expect(homeOf(ws)).toMatch(/^\*\*\* Ana Soares\s*$/m)
  } finally {
    await ws.close()
  }
})

test('blur takes away a row the user emptied, never one that came up blank by itself', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Keep me
*** Drop me
*** Anchor
`)
  const { page } = ws
  const row = (text: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()
  try {
    await gotoSection(page, 'Notebook')
    // Blank the editor from outside, as the pill seed did: no typing.
    await row('Keep me').click()
    await row('Keep me').evaluate((el) => { el.textContent = '' })
    await row('Anchor').click()
    // The user empties this one.
    await row('Drop me').click()
    await page.keyboard.press('End')
    for (const key of Array.from('Drop me', () => 'Backspace')) await page.keyboard.press(key)
    await row('Anchor').click()
    await page.waitForTimeout(1500)
    const home = homeOf(ws)
    expect(home).toContain('*** Keep me')
    expect(home).not.toContain('Drop me')
  } finally {
    await ws.close()
  }
})
