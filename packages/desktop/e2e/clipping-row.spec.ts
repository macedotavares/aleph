// A clipping's row (MD2b, design-system D94): its page arrow after its
// passage's last word (TASKS.md, Outliner, 2026-10-18), and the guide of
// what is under it from under its bullet, beside its passage, however many
// lines the passage runs to (the Inbox, 2026-10-17).

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { pdfOf } from './pdf-fixture.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-17 Sat 09:00]'
const { drawer } = madeAt(STAMP)
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a clip of a long passage that runs over two lines of text in the outline so the guide shows how it starts and where  :clip:
${drawer('cr000000-0000-4000-a000-000000000001', ':KIND: quote\n:NOTER_PAGE: 3\n')}**** under the clip
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** clip
${drawer('cr000000-0000-4000-a000-0000000000c1', ':COLOR: red\n')}`

/**
 * Until a box stops moving. A hoisted title flies in on the hoist morph
 * (D45), so a box read, or a press aimed, in its first frames is somewhere
 * the title doesn't rest: the press landed on the title (TASKS.md, Tests &
 * tooling, 2026-10-19).
 */
async function untilStill(locator: import('@playwright/test').Locator): Promise<void> {
  let last = ''
  await expect.poll(async () => {
    const box = JSON.stringify(await locator.boundingBox())
    const still = box === last
    last = box
    return still
  }, { intervals: [100] }).toBe(true)
}

/** Where a pill's text ends: the right edge, top and bottom of its last line. */
const pillEnd = (pill: import('@playwright/test').Locator) => pill.evaluate((el) => {
  const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
  const rects = [...el.getClientRects()].filter((r) => r.width > 0)
  const last = inPage(rects[rects.length - 1])
  return { right: last.right, top: last.top, bottom: last.bottom, lines: rects.length }
})

test('a clipping’s arrow follows its passage’s last word, and its guide starts under its bullet', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const clip = page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row.is-quote-block') }).first()
    const row = clip.locator(':scope > .outline-item-row')
    // The arrow is the pill's, after its last line; the tag follows it on
    // that line (TASKS.md, Outliner: tags inline, the answers of 2026-10-29
    // and 2026-11-13).
    const arrow = row.locator('.pill-widget .pill-widget-after > .quote-page-mark')
    await expect(arrow).toHaveCount(1)
    const tag = row.locator('.block-tags-inline > .block-tag')
    await expect(tag).toHaveCount(1)
    // The passage stands off its left rule as an untagged quote's does: a
    // tagged row's pill has no padding, and the quote's wins (#2124).
    await expect(row.locator('.pill-widget')).toHaveCSS('padding-left', '6px')
    const end = await pillEnd(row.locator('.clone-pill'))
    expect(end.lines).toBe(2)
    const a = present(await arrow.boundingBox())
    expect(a.x).toBeGreaterThan(end.right)
    expect(a.x).toBeLessThan(end.right + 12)
    expect(a.y + a.height / 2).toBeGreaterThan(end.top)
    expect(a.y + a.height / 2).toBeLessThan(end.bottom)
    const t = present(await tag.boundingBox())
    expect(t.x).toBeGreaterThan(a.x + a.width)
    expect(t.y + t.height / 2).toBeGreaterThan(end.top)
    expect(t.y + t.height / 2).toBeLessThan(end.bottom)
    // Opened, the guide runs from under the bullet, beside the passage.
    await clip.locator('.outline-item-bullet').first().click()
    await expect(page.locator('.block-editor-input', { hasText: /^under the clip$/ })).toBeVisible()
    const guide = await row.evaluate((r) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const before = getComputedStyle(r, '::before')
      const bullet = inPage(r.querySelector('.outline-item-bullet')).getBoundingClientRect()
      return { content: before.content, top: parseFloat(before.top), bulletCenter: bullet.top + bullet.height / 2 - r.getBoundingClientRect().top, height: r.getBoundingClientRect().height }
    })
    // Two lines tall, the guide starts in the first, just under the bullet.
    expect(guide.content).toBe('""')
    expect(guide.height).toBeGreaterThan(40)
    expect(guide.top).toBeGreaterThan(guide.bulletCenter)
    expect(guide.top).toBeLessThan(guide.bulletCenter + 12)
  } finally {
    await ws.close()
  }
})

test('a press beside a wrapped clipping’s last line puts the caret after it; a press on its text selects it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.outline-item-row.is-quote-block').first()
    const widget = row.locator('.pill-widget')
    const end = await pillEnd(row.locator('.clone-pill'))
    expect(end.lines).toBe(2)
    // Right of the last line, past the arrow and the tag: the caret after
    // the pill. The pill's box is as wide as its first line, so this press
    // selected it.
    const tag = present(await row.locator('.block-tags-inline > .block-tag').boundingBox())
    await page.mouse.click(tag.x + tag.width + 30, (end.top + end.bottom) / 2)
    await expect(widget).toBeFocused()
    await expect(widget).toHaveAttribute('data-slot', 'caretRight')
    // On the text of its first line: the pill.
    const pill = present(await row.locator('.clone-pill').boundingBox())
    await page.mouse.click(pill.x + 40, pill.y + 8)
    await expect(widget).toHaveAttribute('data-slot', 'selected')
  } finally {
    await ws.close()
  }
})

test('a link to a clipping ends in a quote mark, outside its line; a link to anything else has none', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a passage worth keeping
${drawer('cr000000-0000-4000-a000-000000000002', ':KIND: quote\n:NOTER_PAGE: 3\n')}*** plain node
${drawer('cr000000-0000-4000-a000-000000000003')}*** see [[id:cr000000-0000-4000-a000-000000000002][a passage worth keeping]] beside [[id:cr000000-0000-4000-a000-000000000003][plain node]]
${drawer('cr000000-0000-4000-a000-000000000004')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator('.block-editor-input', { hasText: /^see/ })
    await expect(editor).toBeVisible()
    const read = () => editor.evaluate((el) => {
      const links = [...el.querySelectorAll<HTMLElement>('.inline-link')]
      return links.map((a) => {
        const style = getComputedStyle(a)
        return {
          text: a.textContent,
          mask: style.maskImage.includes('svg'),
          // The line is the link's border, and its mask shows it up to the
          // mark's room, its end border: over the text alone.
          lineWidth: a.getBoundingClientRect().width,
          textWidth: [...a.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).reduce((w, n) => {
            const r = document.createRange()
            r.selectNodeContents(n)
            return w + r.getBoundingClientRect().width
          }, 0),
          room: parseFloat(style.borderRightWidth),
        }
      })
    })
    const [clip, plain] = await read()
    expect(present(clip).text).toBe('a passage worth keeping')
    expect(present(clip).mask).toBe(true)
    expect(Math.abs(present(clip).lineWidth - present(clip).room - present(clip).textWidth)).toBeLessThanOrEqual(1)
    expect(present(clip).room).toBeGreaterThan(8)
    expect(present(plain).mask).toBe(false)
    expect(present(plain).room).toBe(0)
    // The row saves the link alone: no mark in its text.
    await expect(editor).toHaveText('see a passage worth keeping beside plain node')
  } finally {
    await ws.close()
  }
})

test('a link to a clipping keeps its quote mark beside its last letter, wherever the row wraps', async () => {
  // Filed 2026-10-27 with the web link's mark: the quote mark was a box
  // after the text, which a line can break before (13 of these widths).
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Quote [[id:cr000000-0000-4000-a000-000000000011][a passage worth keeping]] after
${drawer('cr000000-0000-4000-a000-000000000012')}*** a passage worth keeping
${drawer('cr000000-0000-4000-a000-000000000011', ':KIND: quote\n:NOTER_PAGE: 3\n')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const link = page.locator('.inline-link[data-clipping]')
    await expect(link).toHaveCount(1)
    // Each width the row can take: the widths where the link's last box
    // (its end, mark and all) is on a later line than its last letter, or
    // reaches past the row.
    const astray = await link.evaluate((a) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const editor = inPage(a.closest<HTMLElement>('.block-editor-input'))
      const text = inPage([...a.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE).pop())
      const out: number[] = []
      editor.style.flex = '0 0 auto'
      for (let w = 120; w <= 640; w++) {
        editor.style.width = `${w}px`
        const letter = document.createRange()
        letter.setStart(text, text.length - 1)
        letter.setEnd(text, text.length)
        const l = letter.getBoundingClientRect()
        const rects = a.getClientRects()
        const last = inPage(rects[rects.length - 1])
        if (last.top > l.top + l.height / 2 || last.right > editor.getBoundingClientRect().right + 0.5) out.push(w)
      }
      return out
    })
    expect(astray).toEqual([])
  } finally {
    await ws.close()
  }
})

/** Where a title's text ends: the right edge, top and bottom of its last line. */
const lastLine = (title: import('@playwright/test').Locator) => title.evaluate((el) => {
  const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
  const range = document.createRange()
  range.selectNodeContents(el)
  const rects = [...range.getClientRects()].filter((r) => r.width > 0)
  const last = inPage(rects[rects.length - 1])
  return { right: last.right, top: last.top, bottom: last.bottom, lines: new Set(rects.map((r) => Math.round(r.top))).size }
})

test('a clipping’s own page holds the arrow to its place in the PDF after its passage, and View in the corner', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer('cr000000-0000-4000-a000-000000000005')}*** Second page has more words
${drawer('cr000000-0000-4000-a000-000000000006', ':KIND: quote\n:NOTER_PAGE: (2 . 0.0707)\n:NOTER_DOCUMENT: assets/paper.pdf\n')}**** a thought under it
${drawer('cr000000-0000-4000-a000-000000000007')}`)
  const { page } = ws
  try {
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'paper.pdf'), pdfOf([['Hello from the first page'], ['Second page has more words']]))
    await gotoSection(page, 'Notebook')
    const clip = page.locator('.outline-item-row.is-quote-block').first()
    await expect(clip).toBeVisible()
    await clip.locator('.outline-item-bullet').first().dblclick()
    const wrapper = page.locator('.hoist-title-wrapper')
    const arrow = wrapper.locator('.hoist-title-morph > .quote-page-mark--title')
    await expect(arrow).toBeVisible()
    await untilStill(arrow)
    await expect(arrow).toHaveAttribute('aria-label', 'Open paper.pdf at page 2')
    // The arrow follows the passage's last word, on its line; the corner
    // keeps the View button.
    const end = await lastLine(wrapper.locator('.hoist-title'))
    const a = present(await arrow.boundingBox())
    expect(a.x).toBeGreaterThan(end.right)
    expect(a.x).toBeLessThan(end.right + 12)
    expect(a.y + a.height / 2).toBeGreaterThan(end.top)
    expect(a.y + a.height / 2).toBeLessThan(end.bottom)
    await expect(wrapper.locator(':scope > .page-view-button')).toHaveCount(1)
    // A press opens the viewer at the passage's page.
    await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2)
    await expect(page.locator('.pdf-viewer')).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-input')).toHaveValue('2')
    await expect(page.locator('.page[data-page-number="2"] .pdf-clip-box.is-current').first()).toBeAttached({ timeout: 20_000 })
  } finally {
    await ws.close()
  }
})

test('on a long passage’s page, the arrow ends the last line, and a press past it puts the caret at the end', async () => {
  const passage = 'the archive is not a place but a practice of keeping, and what it keeps is chosen by whoever keeps it, so every archive answers a question someone asked'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${passage}
${drawer('cr000000-0000-4000-a000-000000000009', ':KIND: quote\n:NOTER_PAGE: 3\n')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-row.is-quote-block .outline-item-bullet').first().dblclick()
    const title = page.locator('.hoist-title')
    await expect(title).toHaveText(passage)
    const arrow = page.locator('.hoist-title-morph > .quote-page-mark--title')
    await expect(arrow).toBeVisible()
    await untilStill(arrow)
    const end = await lastLine(title)
    expect(end.lines).toBeGreaterThan(1)
    const a = present(await arrow.boundingBox())
    expect(a.x).toBeGreaterThan(end.right)
    expect(a.y + a.height / 2).toBeGreaterThan(end.top)
    expect(a.y + a.height / 2).toBeLessThan(end.bottom)
    // Past the arrow on the last line is the morph's: the caret goes to the end.
    // The press lands halfway into the room past the arrow, however the face
    // wraps the passage.
    const morph = present(await page.locator('.hoist-title-morph').boundingBox())
    const room = morph.x + morph.width - (a.x + a.width)
    expect(room).toBeGreaterThan(6)
    await page.mouse.click(a.x + a.width + Math.min(16, room / 2), a.y + a.height / 2)
    await expect(title).toBeFocused()
    expect(await title.evaluate((el) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const sel = inPage(window.getSelection())
      const range = document.createRange()
      range.selectNodeContents(el)
      range.setEnd(inPage(sel.focusNode), sel.focusOffset)
      return range.toString().length
    })).toBe(passage.length)
  } finally {
    await ws.close()
  }
})

// A clipping's row works as a clone pill's (TASKS.md, Outliner, the answers
// of 2026-10-18): the caret beside it, Enter by its side, Shift+Enter a first
// child, and typing beside it making the row a block that links the
// clipping, which files in the Library with its PDF. Taking the typing away
// leaves the link alone on the row, a link to a node in no other place
// (decision 9 of 2026-11-19, `docs/plans/exact-clones.md`).
test('a clipping’s row takes the caret beside it, Enter by side, Shift+Enter a child, and typing makes a link to it', async () => {
  const PDF_ROW = 'cr000000-0000-4000-a000-000000000010'
  const CLIP = 'cr000000-0000-4000-a000-000000000011'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading the paper
${drawer(PDF_ROW)}*** the passage that matters
${drawer(CLIP, ':KIND: quote\n:NOTER_PAGE: 2\n:NOTER_DOCUMENT: assets/paper.pdf\n')}`)
  const { page } = ws
  const org = () => workspaceText(ws.dir)
  try {
    await gotoSection(page, 'Notebook')
    const clipRow = page.locator('.outline-item-row.is-quote-block').first()
    const pill = clipRow.locator('.clone-pill').first()
    await expect(pill).toBeVisible()
    // Shift+Enter, the pill selected: its first child.
    await pill.click()
    await expect(clipRow.locator('.clone-pill[data-selected="true"]')).toBeVisible()
    await page.keyboard.press('Shift+Enter')
    const clipItem = page.locator('.outline-item', { has: clipRow }).first()
    await expect(clipItem.locator('.outline-item-children .block-editor-input:focus')).toHaveCount(1)
    await page.keyboard.type('a thought under it')
    await expect.poll(org).toMatch(/#\+end_quote\n\*\*\*\* a thought under it\n/)

    // A click beside it puts the caret on its right; Enter makes the row after it.
    const box = present(await pill.boundingBox())
    await page.mouse.click(box.x + box.width + 30, box.y + box.height / 2)
    await expect(clipRow.locator('.pill-widget')).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.press('Enter')
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')
    await page.keyboard.type('after the clipping')
    await expect.poll(org).toMatch(/\*\*\* after the clipping\n/)

    // Typing beside it: the row is a block linking the clipping, and the
    // clipping files in the Library with its row and its PDF.
    // The space between them comes with the first key, as beside any pill.
    await page.mouse.click(box.x + box.width + 30, box.y + box.height / 2)
    await page.keyboard.type('contradicts Smith')
    await expect.poll(org).toContain(`[[id:${CLIP}][the passage that matters]] contradicts Smith\n`)
    const library = present(present(org().split('** Library')[1]).split('\n** ')[0])
    expect(library).toContain(`:ID: ${CLIP}`)
    expect(library).toContain(':NOTER_DOCUMENT: assets/paper.pdf')
    expect(library).toContain('a thought under it')

    // Brought back to the link alone, the row is a link to a node in no other
    // place, and stays one (docs/plans/exact-clones.md, decision 9, 2026-11-19;
    // `library-home.test.ts`, "leaves an untagged node in the Library, the row
    // a link to it"): a row of its own under Home whose text is the link, no
    // `[[ref:…]]` line and no diamond. The clipping stays filed in the Library
    // with its PDF and the rows under it.
    for (const key of Array.from(' contradicts Smith', () => 'Backspace')) await page.keyboard.press(key)
    await page.keyboard.press('Escape')
    await expect.poll(org).not.toContain('contradicts Smith')
    await expect.poll(() => org().split('\n** Library')[0]).toContain(`*** [[id:${CLIP}][the passage that matters]]\n`)
    expect(org().split('\n** Library')[0]).not.toContain(`:ID: ${CLIP}`)
    expect(org()).not.toContain(`[[ref:${CLIP}]`)
    const kept = present(present(org().split('\n** Library')[1]).split('\n** ')[0])
    expect(kept).toContain(`:ID: ${CLIP}`)
    expect(kept).toContain(':NOTER_DOCUMENT: assets/paper.pdf')
    expect(kept).toContain('a thought under it')
    const back = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input .inline-link') }).first()
    await expect(back).toBeVisible()
    await expect(back.locator('.inline-link')).toContainText('the passage that matters')
    await expect(back.locator('.outline-item-bullet')).not.toHaveAttribute('data-glyph', 'diamond')
    await expect(back.locator('.clone-pill')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A clipping that lives on keeps its PDF's row: deleted from its day, the
// row files in the Library with what is under it (TASKS.md, 2026-10-18).
test('a PDF row deleted while a clipping of it lives elsewhere files in the Library, its clipping under it', async () => {
  const quote = (id: string, passage: string) =>
    `${drawer(id, ':KIND: quote\n:NOTER_PAGE: 1\n:NOTER_DOCUMENT: assets/paper.pdf\n')}#+begin_quote\n${passage}\n#+end_quote\n`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer('cr000000-0000-4000-a000-000000000010', ':NOTER_DOCUMENT: assets/paper.pdf\n')}**** 
${quote('cr000000-0000-4000-a000-000000000011', 'a passage under it')}*** 
${quote('cr000000-0000-4000-a000-000000000012', 'a passage kept on Home')}*** Notes
${drawer('cr000000-0000-4000-a000-000000000013')}`)
  const { page } = ws
  try {
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'paper.pdf'), pdfOf([['Hello from the first page']]))
    await gotoSection(page, 'Notebook')
    // The caret past the chip, then the row's delete.
    const row = page.locator('.block-editor-input', { has: page.locator('.file-chip') }).first()
    const box = present(await row.boundingBox())
    await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2)
    await expect(row).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Shift+Backspace')
    await expect(page.locator('.block-editor-input .file-chip')).toHaveCount(0)
    const org = () => workspaceText(ws.dir)
    await expect.poll(org).toMatch(/\n\*\* Library\n[\s\S]*\n\*\*\* \[\[file:assets\/paper\.pdf\]\[paper\.pdf\]\]\n[\s\S]*a passage under it/)
    await gotoSection(page, 'Library')
    await expect(page.locator('.file-chip', { hasText: 'paper.pdf' }).first()).toBeVisible()
  } finally {
    await ws.close()
  }
})

// The answer, 2026-11-13: a clipping's own page lists under References the
// row holding its PDF, as Clipped from, then the other clippings of the same
// PDF, in page order.
test('a clipping’s page lists the row holding its PDF, then the other clippings in page order', async () => {
  const quote = (id: string, page: string) => drawer(id, `:KIND: quote\n:NOTER_PAGE: ${page}\n:NOTER_DOCUMENT: assets/paper.pdf\n`)
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer('cr000000-0000-4000-a000-000000000011', ':NOTER_DOCUMENT: assets/paper.pdf\n')}**** A passage from page three
${quote('cr000000-0000-4000-a000-000000000012', '(3 . 0.4)')}**** A passage from page one
${quote('cr000000-0000-4000-a000-000000000013', '(1 . 0.1)')}**** A passage from page two
${quote('cr000000-0000-4000-a000-000000000014', '(2 . 0.5)')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-row', { hasText: 'paper.pdf' }).first().locator('.outline-item-bullet').first().click()
    const two = page.locator('.outline-item-row', { hasText: 'A passage from page two' }).first()
    await expect(two).toBeVisible()
    await two.locator('.outline-item-bullet').first().dblclick()
    const group = (title: string) => page.locator('.references-subsection', { has: page.locator('.disclosure-toggle', { hasText: title }) })
    await expect(group('Clipped from')).toBeVisible()
    await expect(group('Clipped from').locator('.outline-item-row')).toHaveCount(1)
    await expect(group('Clipped from').locator('.outline-item-row').first()).toContainText('paper.pdf')
    const others = group('Other clippings').locator('.outline-item-row')
    await expect(others).toHaveCount(2)
    expect(await others.allInnerTexts()).toEqual([expect.stringContaining('page one'), expect.stringContaining('page three')])
  } finally {
    await ws.close()
  }
})
