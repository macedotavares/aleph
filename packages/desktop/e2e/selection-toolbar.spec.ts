// The selection toolbar and highlight (docs/plans/selection-toolbar.md) in
// the packaged app: a mouse selection brings it up and a keyboard one
// doesn't, its buttons style the selection and show what it has, Escape and
// typing take it away, Link opens the picker `@` opens, Search opens Cmd+F's
// box with the selection, and a page's title has no Link. Highlight reaches
// the file as `==text==`, split around a pill.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'
import { FLUENT_ICONS } from '../src/assets/icons/fluent-icons.js'
import { inkIn } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const ANA = 'st000000-0000-4000-a000-000000000002'
const PILL = `[[id:${ANA}][Ana]]`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ask ${PILL} about the review
${drawer('st000000-0000-4000-a000-000000000001')}*** Ana
${drawer(ANA)}*** Notes for the week
${drawer('st000000-0000-4000-a000-000000000003')}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
const toolbar = (page: Page) => page.locator('.floating-toolbar[aria-label="Format"]')
const button = (page: Page, id: string) => toolbar(page).locator(`[data-action="${id}"]`)

/** The middle of `text`'s first occurrence in `el`, and its ends, in the window. */
async function textBox(el: Locator, text: string): Promise<{ start: { x: number; y: number }; mid: { x: number; y: number }; end: { x: number; y: number } }> {
  return el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      const r = range.getBoundingClientRect()
      const y = r.top + r.height / 2
      return { start: { x: r.left + 1, y }, mid: { x: r.left + r.width / 2, y }, end: { x: r.right - 1, y } }
    }
    throw new Error(`no "${word}"`)
  }, text)
}

async function doubleClick(page: Page, el: Locator, word: string): Promise<void> {
  const { mid } = await textBox(el, word)
  await page.mouse.dblclick(mid.x, mid.y)
}

/** A drag from the start of `from` to the end of `to`. */
async function drag(page: Page, el: Locator, from: string, to: string): Promise<void> {
  const a = (await textBox(el, from)).start
  const b = (await textBox(el, to)).end
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 6 })
  await page.mouse.up()
}

const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? '')

test('a mouse selection brings the toolbar, its buttons style it, and highlight splits around a pill', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^ask/ }).first()
    await row.click()

    // A double-click on a word: the toolbar, over it, its icons at their size.
    await doubleClick(page, row, 'review')
    await expect(toolbar(page)).toBeVisible()
    await expect(button(page, 'text.link')).toBeVisible()
    // Untransformed sizes: the toolbar scales in as it appears.
    const icon = await button(page, 'text.bold').evaluate((b) => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      return {
        svg: parseFloat(getComputedStyle(inPage(b.querySelector('svg'))).width),
        box: (b as HTMLElement).offsetWidth,
      }
    })
    expect(icon.box).toBe(28)
    expect(icon.svg).toBeGreaterThanOrEqual(16)
    const bar = await toolbar(page).boundingBox()
    const word = (await textBox(row, 'review')).mid
    expect(present(bar).y + present(bar).height).toBeLessThan(word.y)

    // Bold, and the button shows on; the selection stays.
    await button(page, 'text.bold').click()
    await expect(row.locator('.em-bold')).toHaveText('review')
    await expect(button(page, 'text.bold')).toHaveAttribute('aria-pressed', 'true')
    expect(await selected(page)).toBe('review')
    await expect.poll(() => readOrg(ws)).toContain(`*** ask ${PILL} about the *review*\n`)

    // Escape takes the toolbar away and keeps the selection and the row.
    await page.keyboard.press('Escape')
    await expect(toolbar(page)).toHaveCount(0)
    expect(await selected(page)).toBe('review')
    await expect(row).toBeFocused()

    // A selection from the keyboard brings none.
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Shift+Alt+ArrowLeft')
    expect(await selected(page)).toBe('review')
    await page.waitForTimeout(150)
    await expect(toolbar(page)).toHaveCount(0)

    // Highlight over the pill: shown whole, split in the file.
    await drag(page, row, 'ask', 'about')
    await expect(toolbar(page)).toBeVisible()
    await button(page, 'text.highlight').click()
    await expect(row.locator('.em-highlight .inline-link')).toHaveCount(1)
    await expect(button(page, 'text.highlight')).toHaveAttribute('aria-pressed', 'true')
    // As tall as the line, the selection band's height.
    const { band, line } = await row.evaluate((el) => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      const hl = inPage(el.querySelector<HTMLElement>('.em-highlight'))
      return { band: inPage(hl.getClientRects()[0]).height, line: parseFloat(getComputedStyle(hl).lineHeight) }
    })
    expect(Math.abs(band - line)).toBeLessThanOrEqual(0.5)
    await expect.poll(() => readOrg(ws)).toContain(`*** ==ask== ${PILL} ==about== the *review*\n`)

    // Typing takes the toolbar away.
    await doubleClick(page, row, 'the')
    await expect(toolbar(page)).toBeVisible()
    await page.keyboard.type('a')
    await expect(toolbar(page)).toHaveCount(0)
    await expect.poll(() => readOrg(ws)).toContain(`*** ==ask== ${PILL} ==about== a *review*\n`)

    // Clear formatting over all of it: the pill stays.
    await drag(page, row, 'ask', 'review')
    await button(page, 'text.clear').click()
    await expect(row.locator('.em')).toHaveCount(0)
    await expect.poll(() => readOrg(ws)).toContain(`*** ask ${PILL} about a review\n`)

    // Cmd+Shift+H on a selection, from the keyboard.
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('ControlOrMeta+Shift+h')
    await expect(row.locator('.em-highlight')).toHaveText('review')
    await expect.poll(() => readOrg(ws)).toContain(`*** ask ${PILL} about a ==review==\n`)
  } finally {
    await ws.close()
  }
})

test('Link opens the picker on the selection, and Search opens the box with it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^Notes/ }).first()
    await row.click()

    await doubleClick(page, row, 'week')
    await button(page, 'text.link').click()
    await expect(toolbar(page)).toHaveCount(0)
    await expect(page.locator('.mention-autocomplete')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)

    // A press outside closes it too, on another row as on the page.
    await doubleClick(page, row, 'week')
    await button(page, 'text.link').click()
    await expect(page.locator('.mention-autocomplete')).toBeVisible()
    await page.locator('.block-editor-input', { hasText: /^Ana$/ }).click()
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)

    await doubleClick(page, row, 'week')
    await button(page, 'text.search').click()
    await expect(toolbar(page)).toHaveCount(0)
    await expect(page.locator('.global-search-input')).toHaveValue('week')
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('a page’s title has the toolbar with no Link', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^Notes/ }).first()
    await row.click()
    await page.keyboard.press('ControlOrMeta+.')
    const title = page.locator('.app-main [data-formats]', { hasText: /^Notes for the week$/ }).first()
    await expect(title).toBeVisible()
    await title.click()
    await doubleClick(page, title, 'week')
    await expect(toolbar(page)).toBeVisible()
    await expect(button(page, 'text.link')).toHaveCount(0)
    await button(page, 'text.italic').click()
    await expect.poll(() => readOrg(ws)).toContain('*** Notes for the /week/\n')
  } finally {
    await ws.close()
  }
})

test('Link to a node draws an @, centred as its neighbours are in both themes (#2218)', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^ask/ }).first()
    await row.click()
    await doubleClick(page, row, 'review')
    const link = button(page, 'text.link')
    await expect(link).toHaveAttribute('aria-label', 'Link to a node')
    expect(await link.locator('svg path').evaluateAll((paths) => paths.map((p) => p.getAttribute('d')))).toEqual([...FLUENT_ICONS.mention[16].regular])
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      // The mark's ink, off the button's centre: the @, and the code and clear buttons beside it.
      const off = async (id: string) => {
        const box = present(await button(page, id).boundingBox())
        const ink = present(await inkIn(page, box))
        return { x: (ink.left + ink.right) / 2 - (box.x + box.width / 2), y: (ink.top + ink.bottom) / 2 - (box.y + box.height / 2) }
      }
      // The toolbar scales in as it appears, so it is read once it has landed.
      await expect.poll(async () => (await button(page, 'text.link').boundingBox())?.width).toBe(28)
      const at = await off('text.link')
      for (const id of ['text.code', 'text.clear']) expect(Math.abs(at.y - (await off(id)).y), `${scheme} ${id}`).toBeLessThanOrEqual(0.75)
      expect(Math.abs(at.x), scheme).toBeLessThanOrEqual(0.75)
      await toolbar(page).screenshot({ path: test.info().outputPath(`toolbar-${scheme}.png`) })
    }
  } finally {
    await ws.close()
  }
})
