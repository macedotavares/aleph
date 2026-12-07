// An image row is a node, and it shows as its chip wherever it is
// (docs/plans/clones-pills-links.md; the answers of 2026-10-04). A
// mention of it is the image's chip, with the figure the chip opens; a
// clone of it is the chip with no pill around it; its page is titled with
// the file's name, the image under it, and renaming the title renames the
// file and every link to it, one undo step.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const IMG = 'in000000-0000-4000-a000-000000000001'
const TEXT = 'in000000-0000-4000-a000-000000000002'
const COPY = 'in000000-0000-4000-a000-000000000003'

// A 1×1 red PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** The image in Home and in a meeting (a clone), mentioned in a row, and its file named in another. */
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/beach.png][beach.png]]
${drawer(IMG)}*** Went to the [[id:${IMG}][beach.png]] today
${drawer(TEXT)}*** a copy [[file:assets/beach.png][beach.png]] here
${drawer(COPY)}*** Meeting
**** [[ref:${IMG}][beach.png]]
`

const org = (ws: Workspace) => workspaceText(ws.dir)
const asset = (ws: Workspace, name: string) => existsSync(join(ws.dir, 'assets', name))
const editor = (page: Page, id: string) => page.locator(`.block-editor-input[data-block-id="${id}"]`).first()

async function open(): Promise<Workspace> {
  const ws = await launchWith(SOURCE)
  mkdirSync(join(ws.dir, 'assets'), { recursive: true })
  writeFileSync(join(ws.dir, 'assets', 'beach.png'), PNG)
  await gotoSection(ws.page, 'Notebook')
  return ws
}

test("a mention of an image is the image's chip, and opens its figure", async () => {
  const ws = await open()
  const { page } = ws
  try {
    const chip = editor(page, TEXT).locator('.file-chip')
    await expect(chip).toHaveAttribute('data-link-id', IMG)
    await expect(chip).toHaveAttribute('data-file-path', 'assets/beach.png')
    await expect(editor(page, TEXT).locator('.inline-link')).toHaveCount(0)
    const row = page.locator('.outline-item', { has: editor(page, TEXT) }).first()
    await chip.click()
    await expect(row.locator('.attachment-image').first()).toBeVisible()
    // The file still says it is a link to the node.
    expect(org(ws)).toContain(`Went to the [[id:${IMG}][beach.png]] today`)
  } finally {
    await ws.close()
  }
})

test('a clone of an image selects as the chip, with no pill around it', async () => {
  const ws = await open()
  const { page } = ws
  try {
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first()
    const row = meeting.locator(`.outline-item-row[data-row-block-id="${IMG}"]`).first()
    if (!(await row.isVisible())) await meeting.locator('.outline-item-bullet').first().click()
    const widget = row.locator('.pill-widget')
    await widget.click()
    await page.keyboard.press('ArrowLeft')
    await expect(widget).toHaveAttribute('data-slot', 'selected')
    const look = await widget.locator('.clone-pill').evaluate((el) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const pill = getComputedStyle(el)
      const chip = getComputedStyle(inPage(el.querySelector('.file-chip')))
      return { ring: pill.borderTopColor, pillFill: pill.backgroundColor, chipRing: chip.outlineStyle === 'none' ? 0 : parseFloat(chip.outlineWidth) }
    })
    expect(look.ring).toBe('rgba(0, 0, 0, 0)')
    expect(look.pillFill).toBe('rgba(0, 0, 0, 0)')
    // Selected as a chip is (design-system D40): its 2px ring.
    expect(look.chipRing).toBe(2)
  } finally {
    await ws.close()
  }
})

// a report, 2026-10-06: a click on a clone's chip didn't open or
// close its figure; it took double-clicks and leaving the row. The clone's
// chip only selected the pill.
test("a click on a clone's chip opens and closes its figure; a double-click renames the file", async () => {
  const ws = await open()
  const { page } = ws
  try {
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first()
    const row = meeting.locator(`.outline-item-row[data-row-block-id="${IMG}"]`).first()
    if (!(await row.isVisible())) await meeting.locator('.outline-item-bullet').first().click()
    // The clone is Meeting's one row: its figure is Meeting's one figure.
    const figure = meeting.locator('.attachment-image')
    const chip = row.locator('.file-chip')
    // A figure starts closed; its chip opens it, and says so.
    await expect(figure).toHaveCount(0)
    await expect(chip).not.toHaveAttribute('data-open', 'true')
    await chip.click()
    await expect(figure).toHaveCount(1)
    await expect(chip).toHaveAttribute('data-open', 'true')
    await chip.click()
    await expect(figure).toHaveCount(0)
    await expect(chip).not.toHaveAttribute('data-open', 'true')

    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    // The double-click toggled nothing on the way.
    await expect(figure).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test("Cmd+. on a selected chip opens the image's page; its title renames the file, and undo names it back", async () => {
  const ws = await open()
  const { page } = ws
  try {
    await editor(page, TEXT).locator('.file-chip').click()
    await page.keyboard.press('ControlOrMeta+.')
    const title = page.locator('.hoist-title--file')
    await expect(title).toHaveText('beach.png')
    await expect(title.locator('.file-chip-thumb')).toHaveCount(0)
    await expect(page.locator('.file-node-body .attachment-image')).toBeVisible()

    await title.locator('.hoist-title-stem').click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const range = document.createRange()
      range.selectNodeContents(inPage(document.querySelector('.hoist-title-stem')))
      const sel = inPage(getSelection())
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await page.keyboard.type('praia')
    await page.keyboard.press('Enter')
    await expect(title).toHaveText('praia.png')
    await expect.poll(() => asset(ws, 'praia.png')).toBe(true)
    expect(asset(ws, 'beach.png')).toBe(false)
    // Every link follows: the image row, the mention's label, the copy.
    await expect.poll(() => org(ws)).toContain(`Went to the [[id:${IMG}][praia.png]] today`)
    const renamed = org(ws)
    expect(renamed).toContain('[[file:assets/praia.png][praia.png]]')
    expect(renamed).toContain('a copy [[file:assets/praia.png][praia.png]] here')
    expect(renamed).not.toContain('beach.png')

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => asset(ws, 'beach.png')).toBe(true)
    expect(asset(ws, 'praia.png')).toBe(false)
    await expect.poll(() => org(ws)).toContain(`Went to the [[id:${IMG}][beach.png]] today`)
    expect(org(ws)).toContain('a copy [[file:assets/beach.png][beach.png]] here')
  } finally {
    await ws.close()
  }
})

// a report, 2026-10-06: a fresh @-mention of an image, hoisted at
// once, opened a page titled with a chip. Until it loses focus the row is a
// block of its own holding the link; a row that is one link with nothing
// under it stands for its node, so its page is the node's.
test("a fresh mention of an image, hoisted before it leaves its row, opens the image's page", async () => {
  const ws = await open()
  const { page } = ws
  try {
    // Under a new row: under Home, which holds the image already, the row
    // could only stay a link (a node sits under a parent once).
    await page.locator('.outline-item-add-row').last().click()
    await page.locator('.block-editor-input:focus').waitFor()
    await page.waitForTimeout(400)
    await page.keyboard.type('Diary', { delay: 30 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    await page.keyboard.type('@beac', { delay: 40 })
    await page.locator('.mention-autocomplete-item').filter({ hasText: /^beach\.png/ }).first().click()
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input:focus') }).first()
    await expect(row).toHaveClass(/is-virtual-pill/)
    await row.locator('.outline-item-bullet').dblclick()
    await expect(page.locator('.hoist-title--file')).toHaveText('beach.png')
    await expect(page.locator('.hoist-title .file-chip')).toHaveCount(0)
    // One level up is Diary, where the row it left is a clone of the image
    // now, written as a placement line.
    await page.keyboard.press('ControlOrMeta+Shift+.')
    await expect(page.locator('.hoist-title:not(.hoist-title--file)')).toHaveText('Diary')
    await expect(page.locator(`.outline-item-row[data-row-block-id="${IMG}"]`)).toHaveCount(1)
    await expect(page.locator('.outline-item-row.is-virtual-pill')).toHaveCount(0)
    await expect.poll(() => org(ws)).toMatch(new RegExp(`\\*\\*\\* Diary\\n(:[^\\n]*\\n)*\\*\\*\\*\\* \\[\\[ref:${IMG}\\]`))
  } finally {
    await ws.close()
  }
})

// the word, 2026-10-06 ("do what I mean"): a copied chip pasted alone
// on a row is the image, as a mention of it is: on leaving the row it joins
// the image's node, where it used to make a second node of the same file.
test("a copied chip pasted alone on a row joins the image's node", async () => {
  const ws = await open()
  const { page } = ws
  try {
    await page.locator('.outline-item-add-row').last().click()
    await page.locator('.block-editor-input:focus').waitFor()
    await page.waitForTimeout(400)
    await page.keyboard.type('Diary', { delay: 30 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const data = new DataTransfer()
      data.setData('text/plain', '[[file:assets/beach.png][beach.png]]')
      inPage(document.activeElement).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await page.waitForTimeout(400)
    await page.locator('.section-title').click()
    const diary = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Diary$/ }) }).first()
    await expect(diary.locator(`.outline-item-row[data-row-block-id="${IMG}"]`)).toHaveCount(1)
    await expect.poll(() => org(ws)).toMatch(new RegExp(`\\*\\*\\* Diary\\n(:[^\\n]*\\n)*\\*\\*\\*\\* \\[\\[ref:${IMG}\\]`))
    // One undo makes it the pasted file again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(diary.locator(`.outline-item-row[data-row-block-id="${IMG}"]`)).toHaveCount(0)
    await expect(diary.locator('.file-chip')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test("a chip's right-click menu opens its page", async () => {
  const ws = await open()
  const { page } = ws
  try {
    await editor(page, COPY).locator('.file-chip').click({ button: 'right' })
    await page.getByText('Open image page').click()
    await expect(page.locator('.hoist-title--file')).toHaveText('beach.png')
  } finally {
    await ws.close()
  }
})
