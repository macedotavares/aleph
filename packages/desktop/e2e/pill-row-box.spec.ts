// A row resting as a pill, its own text (design-system D133, the Inbox, an
// answer and notes of 2026-11-18). Selected, its cell draws one box
// around its text and its tags, a 1px ring in its node's colour framing its
// lines, so it is centred on its bullet and on its text, a field's name in a
// properties table among them (the Inbox, 2026-11-18), the column's width
// for a wrapped row and hugging one shorter than its line (the note,
// 2026-11-20), clear of the reference count after it. With the caret beside it, no ring: its
// text breathes from its ink to that colour and back, and right of the pill
// the caret stands after the tags. A press in the blank after its tags, or
// on the row beside its cell, puts the caret at the nearer side; a
// double-click opens its text with the caret under the pointer; `#` typed
// beside it keeps its text wrapping. Read from the pixels, in both themes.
// Each node shows whole in two places, Home and Trips, so its rows are
// clones and rest as pills (docs/plans/exact-clones.md: a node's only row
// outside the Library is the node itself, and draws its text).

import { expect, test, type Locator, type Page } from '@playwright/test'
import { colourDistance, elementInk, mainColour, textInk, type Rgb } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-18 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const LONG = 'pb000000-0000-4000-a000-000000000001'
const SHORT = 'pb000000-0000-4000-a000-000000000002'
const TEXT =
  'A very long row about the trip to the north in May: the train from Lisbon, two nights in Porto, a day on the Douro, ' +
  'and back through Coimbra to see the old university and its library, with a stop in Aveiro for the canals and the beach.'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A plain row above
${drawer('pb000000-0000-4000-a000-000000000010')}*** [[id:${LONG}][${TEXT}]]
${drawer('pb000000-0000-4000-a000-000000000011')}*** [[id:${SHORT}][Rio de Janeiro]]
${drawer('pb000000-0000-4000-a000-000000000012')}*** A plain row below
${drawer('pb000000-0000-4000-a000-000000000013')}*** see [[id:${LONG}][the trip]] again
${drawer('pb000000-0000-4000-a000-000000000014')}*** Trips, where both show whole again
${drawer('pb000000-0000-4000-a000-000000000015')}**** [[id:${LONG}][${TEXT}]]
**** [[id:${SHORT}][Rio de Janeiro]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** ${TEXT}  :viagem:
${drawer(LONG)}*** Rio de Janeiro
${drawer(SHORT)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** viagem
${drawer('pb000000-0000-4000-a000-0000000000a1', ':COLOR: red\n')}`

const rowOf = (page: Page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
const widget = (page: Page, id: string) => rowOf(page, id).locator('.pill-widget').first()
const cellOf = (w: Locator) => w.locator('xpath=ancestor::*[contains(@class, "block-title-cell")][1]')
const plainBelow = (page: Page) => page.locator('.outline-item-row', { hasText: 'A plain row below' }).first()

/** A colour as the page paints it: a swatch of `expr`, read from its pixels. */
async function painted(page: Page, expr: string): Promise<Rgb> {
  await page.evaluate((expr) => {
    const swatch = document.createElement('div')
    swatch.id = 'pill-row-swatch'
    swatch.style.cssText = `position:fixed;left:0;top:0;width:24px;height:24px;z-index:99999;background:${expr}`
    document.body.appendChild(swatch)
  }, expr)
  const colour = await mainColour(page, { x: 2, y: 2, width: 20, height: 20 })
  await page.evaluate(() => document.getElementById('pill-row-swatch')?.remove())
  return colour
}

/**
 * The pixels of `clip` that draw `colour` (within 0.08 in OKLab), each a
 * device pixel's box in CSS px, and the colour its glyphs draw most.
 */
async function pixelsOf(page: Page, clip: { x: number; y: number; width: number; height: number }, colour: Rgb, ground: Rgb) {
  const at = { x: Math.floor(clip.x), y: Math.floor(clip.y), width: Math.ceil(clip.width), height: Math.ceil(clip.height) }
  const png = await page.screenshot({ clip: at, scale: 'device', caret: 'hide', animations: 'allow' })
  const raw = await page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const g = inPage(new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    return { w: bitmap.width, h: bitmap.height, d: [...g.getImageData(0, 0, bitmap.width, bitmap.height).data] }
  }, png.toString('base64'))
  const scale = raw.w / at.width
  const hits: Array<{ x: number; y: number; size: number }> = []
  const counts = new Map<string, number>()
  for (let y = 0; y < raw.h; y++) {
    for (let x = 0; x < raw.w; x++) {
      const i = (y * raw.w + x) * 4
      const px: Rgb = [present(raw.d[i]), present(raw.d[i + 1]), present(raw.d[i + 2])]
      if (colourDistance(px, colour) < 0.08) hits.push({ x: at.x + x / scale, y: at.y + y / scale, size: 1 / scale })
      // A glyph's core: well clear of the ground.
      if (colourDistance(px, ground) > 0.25) counts.set(px.join(), (counts.get(px.join()) ?? 0) + 1)
    }
  }
  const ink = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].split(',').map(Number) as Rgb | undefined
  return { hits, ink }
}

/**
 * A ring in `colour` around the cell `box`, read where it crosses strips
 * across each edge: the outside of each side, or null where none draws.
 * Down the text's left part, above and below, where a chip never stands.
 */
async function ringOf(page: Page, box: { x: number; y: number; width: number; height: number }, colour: Rgb, ground: Rgb) {
  const x = box.x + 30
  const midY = box.y + box.height / 2
  const strip = async (clip: { x: number; y: number; width: number; height: number }) => (await pixelsOf(page, clip, colour, ground)).hits
  const [left, right, top, bottom] = [
    // Each strip stops short of the glyphs, which breathe in the same colour.
    await strip({ x: box.x - 12, y: midY - 3, width: 11, height: 6 }),
    await strip({ x: box.x + box.width - 3, y: midY - 3, width: 11, height: 6 }),
    await strip({ x: x - 3, y: box.y - 4, width: 6, height: 10 }),
    await strip({ x: x - 3, y: box.y + box.height - 3, width: 6, height: 9 }),
  ]
  return {
    left: left.length === 0 ? null : Math.min(...left.map((p) => p.x)),
    right: right.length === 0 ? null : Math.max(...right.map((p) => p.x + p.size)),
    top: top.length === 0 ? null : Math.min(...top.map((p) => p.y)),
    bottom: bottom.length === 0 ? null : Math.max(...bottom.map((p) => p.y + p.size)),
  }
}

/** The pill's text colour at either end of its breath: its animation paused there. */
async function atPeak(w: Locator, peak: boolean) {
  await expect
    .poll(() => w.locator('.clone-pill').evaluate((el) => el.getAnimations().some((a) => (a as CSSAnimation).animationName === 'row-pill-breathe')))
    .toBe(true)
  await w.locator('.clone-pill').evaluate((el, peak) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const breath = inPage(el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'row-pill-breathe'))
    breath.pause()
    breath.currentTime = peak ? Number(inPage(breath.effect).getTiming().duration) - 1 : 0
  }, peak)
}

/** Where `word` is drawn in `el`: its middle, in client px. */
const wordAt = (el: Locator, word: string) =>
  el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = (n.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(n, at)
      range.setEnd(n, at + word.length)
      const r = range.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    throw new Error(`no "${word}"`)
  }, word)

/** Where a one-line row's text starts, and where it or its last tag ends: the glyphs' boxes and the chips', in client px. */
const runOf = (cell: Locator) =>
  cell.evaluate((el) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    let left = Infinity
    let right = -Infinity
    const text = inPage(el.querySelector('.clone-pill'))
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if ((n.textContent ?? '').replaceAll('\u200B', '').trim() === '') continue
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) {
        left = Math.min(left, r.left)
        right = Math.max(right, r.right)
      }
    }
    for (const chip of el.querySelectorAll('.block-tag')) right = Math.max(right, chip.getBoundingClientRect().right)
    return { left, right }
  })

test('a selected pill row draws one box its width around its text and tags: its lines framed evenly, clear of its count, no fill', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    const short = widget(page, SHORT)
    await expect(long).toBeVisible()
    await expect(rowOf(page, LONG).locator('.block-reference-count')).toBeVisible()
    // The capitals' top and the text's left edge, read at rest, where no ring crosses them.
    const capsAt = async () => textInk(page, cellOf(long), 'A')
    for (const size of ['default', 'large'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate(([t, s]) => {
          document.documentElement.setAttribute('data-theme', t)
          if (s === 'large') document.documentElement.setAttribute('data-text-size', 'large')
          else document.documentElement.removeAttribute('data-text-size')
        }, [theme, size] as const)
        const at = `${size}, ${theme}`
        const ground = await painted(page, 'var(--surface)')
        const red = await painted(page, 'var(--tag-red)')
        const accent = await painted(page, 'var(--accent)')

        // The tagged row, wrapped: one box around every line and its tag.
        await plainBelow(page).locator('.block-editor-input').click()
        const caps = await capsAt()
        await long.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
        await expect(long).toHaveAttribute('data-slot', 'selected')
        const cell = present(await cellOf(long).boundingBox())
        const chip = present(await cellOf(long).locator('.block-tag').first().boundingBox())
        const count = present(await rowOf(page, LONG).locator('.block-reference-count').boundingBox())
        const below = present(await plainBelow(page).locator('.block-title-cell').boundingBox())
        expect(cell.height, at).toBeGreaterThan(60)
        expect(Math.abs(cell.x + cell.width - (below.x + below.width)), `${at}: the column's width`).toBeLessThan(1)
        const ring = await ringOf(page, cell, red, ground)
        for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(ring[side], `${at}: the ring's ${side}`).not.toBeNull()
        // 4px of ground inside a 1px ring to the text's left edge; the box
        // centred on its lines, from the first line's capitals to the last
        // line's chip (centred on its line, D1, on a line of its own at the
        // large size), more than 4px above the capitals, the chip clear.
        expect(Math.abs(caps.left - (present(ring.left) + 1) - 4), `${at}: left`).toBeLessThan(0.75)
        const lines = ((caps.top + caps.bottom) / 2 + chip.y + chip.height / 2) / 2
        const off = (present(ring.top) + present(ring.bottom)) / 2 - lines
        expect(Math.abs(off), `${at}: ${off.toFixed(2)}px below its lines' middle`).toBeLessThanOrEqual(0.75)
        expect(caps.top - (present(ring.top) + 1), `${at}: room above`).toBeGreaterThan(4)
        expect(present(ring.bottom) - 1 - (chip.y + chip.height), `${at}: the chip clear`).toBeGreaterThanOrEqual(1)
        // The cell's right edge, clear of the reference count after it, and
        // every line of text 4px short of the ring.
        expect(Math.abs(present(ring.right) - (cell.x + cell.width)), `${at}: right`).toBeLessThan(0.75)
        expect(present(ring.right), `${at}: clear of the count`).toBeLessThanOrEqual(count.x - 1)
        const widest = await long.locator('.clone-pill').evaluate((el) => Math.max(...[...el.getClientRects()].map((r) => r.right)))
        expect(widest, `${at}: the text inside`).toBeLessThanOrEqual(present(ring.right) - 1 - 4 + 0.75)
        // No fill behind the text: the cell's ground is the page's.
        const fill = await mainColour(page, { x: cell.x + 4, y: cell.y + 6, width: cell.width / 2, height: cell.height - 12 })
        expect(colourDistance(fill, ground), `${at}: no fill`).toBeLessThan(0.02)

        // An untagged node's box is the accent's, and the first one went.
        await short.locator('.clone-pill').click()
        await expect(short).toHaveAttribute('data-slot', 'selected')
        expect((await ringOf(page, present(await cellOf(short).boundingBox()), accent, ground)).left, `${at}: the untagged ring`).not.toBeNull()
        expect((await ringOf(page, cell, red, ground)).left, `${at}: the first box gone`).toBeNull()
      }
    }
  } finally {
    await ws.close()
  }
})

// A one-line pill row's box sits centred on its bullet and on its text, a
// field's name in a properties table among them, tagged or not (the Inbox of
// 2026-11-18, with a screenshot of a field's name: the box stood 2px
// low, set to clear a chip's foot no row without a chip has).
const FASE = 'pb000000-0000-4000-a000-0000000000e1'
const RIO = 'pb000000-0000-4000-a000-0000000000e2'
const LISBON = 'pb000000-0000-4000-a000-0000000000e3'
const FIELD_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[id:${RIO}][Rio de Janeiro]]
*** [[id:${LISBON}][Lisbon Harbour]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Write the thing  :task:
${drawer('pb000000-0000-4000-a000-0000000000e4', ':fase: [[id:pb000000-0000-4000-a000-0000000000e5][in progress]]\n')}**** [[id:${RIO}][Rio de Janeiro]]
${drawer('pb000000-0000-4000-a000-0000000000e6')}**** [[id:${LISBON}][Lisbon Harbour]]
${drawer('pb000000-0000-4000-a000-0000000000e7')}**** A plain row below
${drawer('pb000000-0000-4000-a000-0000000000eb')}*** in progress
${drawer('pb000000-0000-4000-a000-0000000000e5')}*** Rio de Janeiro
${drawer(RIO)}*** Lisbon Harbour  :viagem:
${drawer(LISBON)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** task
${drawer('pb000000-0000-4000-a000-0000000000e8')}**** Fields
${drawer('pb000000-0000-4000-a000-0000000000e9', ':KIND: fields\n')}***** [[ref:${FASE}][fase]]
*** viagem
${drawer('pb000000-0000-4000-a000-0000000000ea', ':COLOR: red\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** fase
${drawer(FASE, ':TYPE: free\n:MULTI: false\n')}`

test("a one-line pill row's box sits centred on its bullet and on its text: a field's name, a row, a tagged row", async () => {
  const ws = await launchWith(FIELD_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Write the thing$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    const field = page.locator('.property-table-key .outline-item-row').filter({ hasText: 'fase' }).first()
    await expect(field).toBeVisible()
    await page.waitForTimeout(400)
    // Each row, the run its text's middle is read from (capitals, or a
    // lowercase word whose ascenders reach as high), and its node's colour.
    const rows = [
      { name: "the field's name", row: field, text: 'fase', colour: 'var(--accent)' },
      { name: 'a row', row: rowOf(page, RIO), text: 'R', colour: 'var(--accent)' },
      { name: 'a tagged row', row: rowOf(page, LISBON), text: 'L', colour: 'var(--tag-red)' },
    ]
    for (const size of ['default', 'large'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate(([t, s]) => {
          document.documentElement.setAttribute('data-theme', t)
          if (s === 'large') document.documentElement.setAttribute('data-text-size', 'large')
          else document.documentElement.removeAttribute('data-text-size')
        }, [theme, size] as const)
        const ground = await painted(page, 'var(--surface)')
        for (const { name, row, text, colour } of rows) {
          const at = `${size}, ${theme}, ${name}`
          const cell = row.locator('.block-title-cell').first()
          // At rest, before any ring: the caret on a plain row, no pill selected.
          await plainBelow(page).locator('.block-editor-input').click()
          await page.keyboard.press('Escape')
          await page.waitForTimeout(100)
          const bullet = await elementInk(page, row.locator('.outline-item-bullet').first(), 1)
          const ink = await textInk(page, cell, text)
          await row.locator('.clone-pill').first().click({ position: { x: 8, y: 8 } })
          await expect(row.locator('[data-row-pill]').first()).toHaveAttribute('data-slot', 'selected')
          const ring = await ringOf(page, present(await cell.boundingBox()), await painted(page, colour), ground)
          for (const side of ['top', 'bottom'] as const) expect(ring[side], `${at}: the ring's ${side}`).not.toBeNull()
          const middle = (present(ring.top) + present(ring.bottom)) / 2
          const onBullet = middle - (bullet.top + bullet.bottom) / 2
          const onText = middle - (ink.top + ink.bottom) / 2
          expect(Math.abs(onBullet), `${at}: ${onBullet.toFixed(2)}px below the bullet's middle`).toBeLessThanOrEqual(0.75)
          expect(Math.abs(onText), `${at}: ${onText.toFixed(2)}px below the text's middle`).toBeLessThanOrEqual(0.75)
          // It hugs the row (the note of 2026-11-20): 4px of ground inside
          // the ring after its last word or tag, as before its first (held
          // on the wrapped row above, whose middle line no bullet stands on).
          expect(ring.right, `${at}: the ring's right`).not.toBeNull()
          const after = present(ring.right) - 1 - (await runOf(cell)).right
          expect(Math.abs(after - 4), `${at}: ${after.toFixed(2)}px after the text`).toBeLessThanOrEqual(0.75)
        }
      }
    }
  } finally {
    await ws.close()
  }
})

test('with the caret beside a pill row, no ring: its text breathes, and right of it the caret stands after its tags', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    const short = widget(page, SHORT)
    await expect(long).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      const ground = await painted(page, 'var(--surface)')
      const red = await painted(page, 'var(--tag-red)')
      const accent = await painted(page, 'var(--accent)')
      const ink = await painted(page, 'var(--ink)')
      for (const [w, colour] of [[long, red], [short, accent]] as const) {
        await w.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
        const tag = cellOf(w).locator('.block-tag').first()
        const chipBefore = (await tag.count()) > 0 ? await tag.boundingBox() : null
        await page.keyboard.press('ArrowRight')
        await expect(w).toHaveAttribute('data-slot', 'caretRight')
        const cell = present(await cellOf(w).boundingBox())
        expect((await ringOf(page, cell, colour, ground)).left, `${theme}: no ring`).toBeNull()
        if (chipBefore !== null) {
          // The tag stays put, and the caret stands after it, on its line.
          const chip = present(await cellOf(w).locator('.block-tag').first().boundingBox())
          expect(Math.abs(chip.x - chipBefore.x), `${theme}: the tag stays`).toBeLessThan(0.5)
          await expect.poll(async () => (await page.locator('.drawn-caret:visible').first().boundingBox())?.x ?? 0).toBeGreaterThan(chip.x + chip.width)
          const caret = present(await page.locator('.drawn-caret:visible').first().boundingBox())
          expect(Math.abs(caret.y + caret.height / 2 - (chip.y + chip.height / 2)), `${theme}: on the tag's line`).toBeLessThan(1)
        }
        // Its first line's glyphs, at either end of the breath.
        const line = { x: cell.x, y: cell.y, width: Math.min(cell.width, 160), height: 22 }
        await atPeak(w, false)
        const rest = present((await pixelsOf(page, line, colour, ground)).ink)
        expect(colourDistance(rest, ink), `${theme}: the breath starts at the ink`).toBeLessThan(0.06)
        await atPeak(w, true)
        const peak = present((await pixelsOf(page, line, colour, ground)).ink)
        expect(colourDistance(peak, colour), `${theme}: the breath reaches the node's colour`).toBeLessThan(0.06)
      }
    }
  } finally {
    await ws.close()
  }
})

test('a press beside a pill row places the caret at the nearer side, from its cell\'s blank or the row\'s margins, selected or not', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    const elsewhere = () => plainBelow(page).locator('.block-editor-input').click()
    const cell = async () => present(await cellOf(long).boundingBox())
    const chip = async () => present(await cellOf(long).locator('.block-tag').first().boundingBox())

    // The blank after the tags, from elsewhere and from the pill selected.
    await elsewhere()
    let c = await cell()
    let t = await chip()
    await page.mouse.click(c.x + c.width - 8, t.y + t.height / 2)
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.press('ArrowLeft')
    await expect(long).toHaveAttribute('data-slot', 'selected')
    c = await cell()
    t = await chip()
    await page.mouse.click(c.x + c.width - 8, t.y + t.height / 2)
    await expect(long).toHaveAttribute('data-slot', 'caretRight')

    // The row's margin past the cell's right, and the room left of the text,
    // inside the box, where the bullet's box ends.
    const row = present(await rowOf(page, LONG).boundingBox())
    await elsewhere()
    c = await cell()
    await page.mouse.click(row.x + row.width - 3, c.y + c.height - 6)
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    await page.mouse.click(c.x - 2, c.y + c.height / 2)
    await expect(long).toHaveAttribute('data-slot', 'caretLeft')
  } finally {
    await ws.close()
  }
})

test("a pill row's tag stands still from rest to selected, the caret beside it, and its text opened by a double-click", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    const tag = rowOf(page, LONG).locator('.block-tag').first()
    const x = async () => present(await tag.boundingBox()).x
    const rest = await x()
    await long.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
    await expect(long).toHaveAttribute('data-slot', 'selected')
    expect(Math.abs((await x()) - rest), 'selected').toBeLessThan(0.5)
    await page.keyboard.press('ArrowRight')
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    expect(Math.abs((await x()) - rest), 'the caret beside it').toBeLessThan(0.5)
    const word = await wordAt(long.locator('.clone-pill'), 'Coimbra')
    await page.mouse.dblclick(word.x, word.y)
    await expect(rowOf(page, LONG).locator('.block-editor-input')).toBeFocused()
    expect(Math.abs((await x()) - rest), 'its text opened').toBeLessThan(0.5)
  } finally {
    await ws.close()
  }
})

test('text typed after a pill row and taken back leaves a row that looks as the pill row does, its tag still', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    const tagOf = (row: Locator) => row.locator('.block-tag').first()
    const x = async (row: Locator) => present(await tagOf(row).boundingBox()).x
    const rest = await x(rowOf(page, LONG))
    const ground = await painted(page, 'var(--surface)')
    const red = await painted(page, 'var(--tag-red)')

    // A letter after the pill makes the row text holding a link; taken
    // back, the row is one link again, still being typed in.
    await long.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
    await page.keyboard.press('ArrowRight')
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.type('dsd')
    // The row holding the link is a row of its own: the one with the caret.
    const row = page.locator('.app-main .outline-item-row:has(> .block-title-cell > .block-editor-input:focus)')
    const editor = row.locator('.block-editor-input')
    await expect(editor).toBeFocused()
    // The letters taken back leave the space typing beside the pill brought.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
    await expect(row).toHaveClass(/is-virtual-pill/)
    expect(await editor.evaluate((el) => /\S\s+$/u.test((el.textContent ?? '').replaceAll('\u200B', '')))).toBe(true)
    expect(Math.abs((await x(row)) - rest), 'the tag, a space after the link').toBeLessThan(0.5)
    // The space deleted, the tag stays.
    await page.keyboard.press('Backspace')
    await expect(row).toHaveClass(/is-virtual-pill/)
    expect(Math.abs((await x(row)) - rest), 'the tag, the link alone').toBeLessThan(0.5)
    const link = editor.locator('.inline-link')
    // No ring line by line round the link.
    expect(await link.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgba(0, 0, 0, 0)')
    // The caret after the tag, on its line.
    const chip = present(await tagOf(row).boundingBox())
    await expect.poll(async () => (await page.locator('.drawn-caret:visible').first().boundingBox())?.x ?? 0).toBeGreaterThan(chip.x + chip.width)
    const caret = present(await page.locator('.drawn-caret:visible').first().boundingBox())
    expect(Math.abs(caret.y + caret.height / 2 - (chip.y + chip.height / 2)), "the caret on the tag's line").toBeLessThan(1)

    // Backspace once more selects the link: the row's box, in its colour.
    await page.keyboard.press('Backspace')
    await expect(link).toHaveAttribute('data-selected', 'true')
    const cell = present(await row.locator('.block-title-cell').boundingBox())
    expect((await ringOf(page, cell, red, ground)).left, 'the box').not.toBeNull()

    // Left, it's the pill row again, its tag still in place.
    await plainBelow(page).locator('.block-editor-input').click()
    await expect(widget(page, LONG)).toBeVisible()
    expect(Math.abs((await x(rowOf(page, LONG))) - rest), 'the tag, a pill row again').toBeLessThan(0.5)
  } finally {
    await ws.close()
  }
})

test('a double-click on a pill row opens its text with the caret under the pointer', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    const word = await wordAt(long.locator('.clone-pill'), 'Coimbra')
    await page.mouse.dblclick(word.x, word.y)
    const editor = rowOf(page, LONG).locator('.block-editor-input')
    await expect(editor).toBeFocused()
    const offset = await editor.evaluate((el) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const sel = inPage(getSelection())
      const range = document.createRange()
      range.setStart(el, 0)
      range.setEnd(inPage(sel.focusNode), sel.focusOffset)
      return range.toString().length
    })
    const start = TEXT.indexOf('Coimbra')
    expect(offset).toBeGreaterThanOrEqual(start)
    expect(offset).toBeLessThanOrEqual(start + 'Coimbra'.length)
  } finally {
    await ws.close()
  }
})

test('# typed beside a tagged pill row opens its tag query with the row still wrapping inside the window', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    await long.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
    await page.keyboard.press('ArrowRight')
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.type('#via')
    await expect(page.locator('.mention-autocomplete-item--selected')).toBeVisible()
    const query = rowOf(page, LONG).locator('.pill-with-tag-query')
    await expect(query).toBeVisible()
    const lines = await query.locator('.clone-pill').evaluate((el) => el.getClientRects().length)
    expect(lines).toBeGreaterThan(2)
    const cell = present(await rowOf(page, LONG).locator('.block-title-cell').boundingBox())
    const below = present(await plainBelow(page).locator('.block-title-cell').boundingBox())
    expect(cell.x + cell.width).toBeLessThanOrEqual(below.x + below.width + 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})
