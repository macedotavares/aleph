// Every editor of a block shows what a write gives it, once the writes pause.
// One being typed in keeps its typing (backlog 01a1fc77-171a,
// docs/plans/open-editors-take-their-text.md).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-11-21 Sat 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const TAGS = '00000000-0000-0000-0000-000000000004'
const NOTES = 'oe000000-0000-4000-a000-000000000001'
const ALPHA = 'oe000000-0000-4000-a000-000000000002'
const PLANS = 'oe000000-0000-4000-a000-000000000003'
const PROJ = 'oe000000-0000-4000-a000-000000000004'
const TMPL = 'oe000000-0000-4000-a000-000000000005'
const GOALS = 'oe000000-0000-4000-a000-000000000006'
const NINA = 'oe000000-0000-4000-a000-000000000007'
const DRAFT = 'oe000000-0000-4000-a000-000000000008'
const SEEING = 'oe000000-0000-4000-a000-000000000009'

const NOTES_AND_ALPHA = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Notes
${drawer(NOTES)}**** alpha
${drawer(ALPHA)}`

function panes(page: Page) {
  const main = page.locator('.app-main:not(.app-main--side)')
  const side = page.locator('.side-pane')
  const openToSide = async (text: string) => {
    await main.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(side.locator('.hoist-title').last()).toHaveText(text)
  }
  return { main, side, openToSide }
}

async function typeAtEnd(page: Page, editor: ReturnType<Page['locator']>, text: string) {
  await editor.click()
  await page.keyboard.press('End')
  await page.keyboard.type(text)
  await page.keyboard.press('Escape')
}

test('a row open in the page and the side pane shows what is typed in the other, and typing in either keeps both', async () => {
  const ws = await launchWith(NOTES_AND_ALPHA)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const { main, side, openToSide } = panes(page)
    await gotoSection(page, 'Notebook')
    await main.locator(`.block-editor-input[data-block-id="${NOTES}"]`).first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await page.keyboard.press('Escape')
    await expect(main.locator(`.block-editor-input[data-block-id="${ALPHA}"]`).first()).toHaveText('alpha')
    await openToSide('Notes')

    const sideAlpha = side.locator(`.block-editor-input[data-block-id="${ALPHA}"]`).first()
    const mainAlpha = main.locator(`.block-editor-input[data-block-id="${ALPHA}"]`).first()
    await typeAtEnd(page, sideAlpha, '!')
    await expect.poll(org).toContain('**** alpha!\n')
    await expect(mainAlpha).toHaveText('alpha!')

    await typeAtEnd(page, mainAlpha, '?')
    await expect.poll(org).toContain('**** alpha!?\n')
    await expect(sideAlpha).toHaveText('alpha!?')
  } finally {
    await ws.close()
  }
})

test('a Template row typed in the side pane shows in the copy open in the page', async () => {
  const ws = await launchWith(`* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Plans
${drawer(PLANS)}** Tags
${drawer(TAGS)}*** projeto
${drawer(PROJ)}**** Template
${drawer(TMPL, ':KIND: template\n')}***** Goals
${drawer(GOALS)}`)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const { main, side } = panes(page)
    await gotoSection(page, 'Notebook')
    await typeAtEndKeepOpen(page, main.locator(`.block-editor-input[data-block-id="${PLANS}"]`).first(), ' #proj')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('projeto')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await page.keyboard.press('Escape')

    await gotoSection(page, 'Tags')
    await main.locator('.block-editor-input', { hasText: /^projeto$/ }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(side.locator('.hoist-title').last()).toHaveText('projeto')
    await gotoSection(page, 'Notebook')

    await side.locator(`.block-editor-input[data-block-id="${TMPL}"]`).first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await page.keyboard.press('Escape')
    await typeAtEnd(page, side.locator(`.block-editor-input[data-block-id="${GOALS}"]`).first(), ' now')
    await expect.poll(() => (org().match(/^\*+ Goals now$/gm) ?? []).length).toBe(2)

    const copy = main.locator('.block-editor-input', { hasText: /^Goals/ }).first()
    await expect(copy).toHaveText('Goals now')
    await typeAtEnd(page, copy, '!')
    await expect.poll(org).toContain('Goals now!\n')
    expect((org().match(/^\*+ Goals now$/gm) ?? []).length).toBe(1)
  } finally {
    await ws.close()
  }
})

async function typeAtEndKeepOpen(page: Page, editor: ReturnType<Page['locator']>, text: string) {
  await editor.click()
  await page.keyboard.press('End')
  await page.keyboard.type(text)
}

test('a page open to the side takes the new name typed in its row', async () => {
  const ws = await launchWith(NOTES_AND_ALPHA)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const { main, side, openToSide } = panes(page)
    await gotoSection(page, 'Notebook')
    await openToSide('Notes')
    await typeAtEnd(page, main.locator(`.block-editor-input[data-block-id="${NOTES}"]`).first(), ' two')
    await expect.poll(org).toContain('*** Notes two\n')
    const title = side.locator('.hoist-title').last()
    await expect(title).toHaveText('Notes two')
    // End doesn't move a title's caret (nor before this change): put it at
    // the end as undo-gestures.spec.ts does.
    await title.click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const range = document.createRange()
      range.selectNodeContents(document.activeElement as HTMLElement)
      range.collapse(false)
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(range)
    })
    await page.keyboard.type('!')
    await page.keyboard.press('Escape')
    await expect.poll(org).toContain('*** Notes two!\n')
  } finally {
    await ws.close()
  }
})

test('a link typed with a space after it keeps the space through a pause', async () => {
  const ws = await launchWith(`* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Nina
${drawer(NINA)}*** draft
${drawer(DRAFT)}`)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const { main } = panes(page)
    await gotoSection(page, 'Notebook')
    const editor = main.locator(`.block-editor-input[data-block-id="${DRAFT}"]`).first()
    await editor.click()
    await page.keyboard.press('End')
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('@Nin')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Nina')
    await page.keyboard.press('Enter')
    await expect(editor.locator('.inline-link')).toHaveCount(1)
    const text = await editor.evaluate((el) => el.textContent ?? '')
    if (!/[ \u00a0]$/.test(text)) await page.keyboard.type(' ')
    await page.waitForTimeout(1000)
    await page.keyboard.type('ok')
    await page.keyboard.press('Escape')
    await expect.poll(org).toContain(`*** [[id:${NINA}][Nina]] ok\n`)
  } finally {
    await ws.close()
  }
})

test('a node renamed in the page relabels its mention open in the side pane', async () => {
  const ws = await launchWith(`* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Notes
${drawer(NOTES)}**** see [[id:${NINA}][Nina]] here
${drawer(SEEING)}*** Nina
${drawer(NINA)}`)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const { main, side, openToSide } = panes(page)
    await gotoSection(page, 'Notebook')
    await openToSide('Notes')
    await typeAtEnd(page, main.locator(`.block-editor-input[data-block-id="${NINA}"]`).first(), ' Q')
    await expect.poll(org).toContain(`[[id:${NINA}][Nina Q]]`)
    const seeing = side.locator(`.block-editor-input[data-block-id="${SEEING}"]`).first()
    await expect(seeing).toHaveText('see Nina Q here')
    await typeAtEnd(page, seeing, '!')
    await expect.poll(org).toContain(`**** see [[id:${NINA}][Nina Q]] here!\n`)
  } finally {
    await ws.close()
  }
})
