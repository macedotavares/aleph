// A field's clear (backlog 01a213d1, `clearable` on `<TextInput>`): every
// search field draws a small round cross at its end while it holds text.
// Clicking it empties the field through the field's own change path (what
// the field drives answers as if the text had been typed away) and leaves the
// caret in it. It takes no Tab stop, so a picker's keyboard use is as it was.
//
// The cross is a mark beside text, so it is measured from pixels in both
// themes (the alignment rule of docs/testing.md): its ink's centre within
// 0.75px of the centre of the typed capitals and of its box, and its ink
// reads against the field's fill (at least 0.07 OKLab, the least that reads).
//
// `CLEAR_SHOTS=<folder>` writes each field's screenshots, both themes, for a look.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { colourDistance, inkIn, mainColour, type Rgb } from './ink.js'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { waitForGraph } from './graph.js'
import { present } from '@aleph/shared'

const THEMES = ['light', 'dark'] as const
const SHOTS = process.env['CLEAR_SHOTS']
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
  await page.waitForTimeout(450)
}

const row = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: text }).first()
const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2

/** What the caret being in the field means: it has focus, and typing lands in it. */
async function caretIsIn(page: Page, input: Locator): Promise<void> {
  await expect(input).toBeFocused()
  await page.keyboard.type('x')
  await expect(input).toHaveValue('x')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
}

/** The pixel of `area` farthest from `from`: the cross's own ink. */
async function farthestFrom(page: Page, area: { x: number; y: number; width: number; height: number }, from: Rgb): Promise<Rgb> {
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  const pixels: Rgb[] = await page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const out: Array<[number, number, number]> = []
    for (let i = 0; i < data.length; i += 4) out.push([inPage(data[i]), inPage(data[i + 1]), inPage(data[i + 2])])
    return out
  }, png.toString('base64'))
  let best = present(pixels[0])
  let far = -1
  for (const p of pixels) {
    const k = colourDistance(p, from)
    if (k > far) {
      far = k
      best = p
    }
  }
  return best
}

/** The ink of the cross's glyph. */
async function glyphInk(page: Page, clear: Locator) {
  const b = present(await clear.locator('svg').first().boundingBox())
  const ink = await inkIn(page, { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 }, 40)
  if (ink === null) throw new Error('the cross draws nothing')
  return ink
}

/**
 * The cross against the typed capitals and the field's box, and its ink
 * against the fill, in both themes. `box` is what draws the field's fill
 * (the field's box, or the Cmd+F bar's modal).
 */
async function measureClear(page: Page, name: string, input: Locator, box: Locator, clear: Locator): Promise<void> {
  await page.addStyleTag({ content: '.drawn-caret { visibility: hidden !important } input { caret-color: transparent !important }' })
  await input.fill('HELLO 28')
  await expect(clear).toBeVisible()
  for (const theme of THEMES) {
    await setTheme(page, theme)
    await page.mouse.move(1, 1)
    await page.waitForTimeout(300)
    const label = `${name}, ${theme}`
    const ib = present(await input.boundingBox())
    const text = await inkIn(page, { x: ib.x + 1, y: ib.y + 3, width: Math.min(ib.width - 2, 110), height: ib.height - 6 })
    expect(text, `${label}: the typed text draws`).not.toBeNull()
    const glyph = await glyphInk(page, clear)
    const bb = present(await box.boundingBox())
    const cb = present(await clear.boundingBox())
    const againstText = centre(glyph) - centre(present(text))
    const againstBox = centre(glyph) - (cb.y + cb.height / 2)
    console.log(`${label}: cross centre ${centre(glyph).toFixed(2)}, capitals ${centre(present(text)).toFixed(2)} (${againstText.toFixed(2)}px), its button ${againstBox.toFixed(2)}px; box ${(bb.y + bb.height / 2).toFixed(2)}`)
    expect(Math.abs(againstText), `${label}: the cross's ink centre against the capitals' centre`).toBeLessThanOrEqual(0.75)
    expect(Math.abs(againstBox), `${label}: the cross's ink centre against its button's centre`).toBeLessThanOrEqual(0.75)
    // On the field's fill: a patch of it just left of the button.
    const fill = await mainColour(page, { x: cb.x - 5, y: cb.y + 4, width: 3, height: cb.height - 8 })
    const ink = await farthestFrom(page, { x: cb.x + 2, y: cb.y + 2, width: cb.width - 4, height: cb.height - 4 }, fill)
    const seen = colourDistance(ink, fill)
    console.log(`${label}: the cross reads ${seen.toFixed(3)} OKLab against the fill`)
    expect(seen, `${label}: the cross reads against the fill`).toBeGreaterThanOrEqual(0.07)
    if (SHOTS !== undefined) {
      const pad = 12
      const png = await page.screenshot({
        clip: { x: Math.max(0, bb.x - pad), y: Math.max(0, bb.y - pad), width: bb.width + 2 * pad, height: bb.height + 2 * pad },
        scale: 'device',
        caret: 'initial',
        animations: 'disabled',
      })
      writeFileSync(join(SHOTS, `${name}-${theme}.png`), png)
    }
  }
  await input.fill('')
  await expect(clear).toHaveCount(0)
}

test('Cmd+F and Cmd+K: the cross shows with text, clears it and its results, keeps the caret', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await row(page, 'Write the thing').click()
    await page.keyboard.press('Escape')

    await page.keyboard.press('ControlOrMeta+f')
    const input = page.locator('.global-search-input')
    const clear = page.locator('.global-search-modal .input-clear')
    await expect(input).toBeFocused()
    await expect(clear).toHaveCount(0)
    await input.fill('Write')
    await expect(clear).toBeVisible()
    await expect(page.locator('.global-search-item', { hasText: 'Write the thing' }).first()).toBeVisible()
    await clear.click()
    await expect(input).toHaveValue('')
    await expect(page.locator('.global-search-results')).toHaveCount(0)
    await expect(clear).toHaveCount(0)
    await expect(page.locator('.global-search-modal')).toBeVisible()
    await caretIsIn(page, input)
    await measureClear(page, 'cmdF', input, page.locator('.global-search-input-row'), clear)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    await page.keyboard.press('ControlOrMeta+k')
    await expect(input).toBeFocused()
    await expect(clear).toHaveCount(0)
    await input.fill('graph')
    await expect(clear).toBeVisible()
    await expect(page.locator('.global-search-item').first()).toBeVisible()
    await clear.click()
    await expect(input).toHaveValue('')
    await caretIsIn(page, input)
  } finally {
    await ws.close()
  }
})

test('a picker\'s search: the cross clears the filter, the list returns, Tab skips it', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await row(page, 'Write the thing').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
    const input = page.locator('.picker-search')
    const clear = page.locator('.picker-search-box .input-clear')
    await expect(input).toBeFocused()
    await expect(clear).toHaveCount(0)
    await expect(page.locator('.picker-item').first()).toBeVisible()
    const all = await page.locator('.picker-item').count()

    await page.keyboard.type('zzzzqq')
    await expect(clear).toBeVisible()
    await expect(page.locator('.picker-item')).toHaveCount(0)
    // Its press leaves focus where it was: no blur, so the picker stays open.
    await clear.click()
    await expect(input).toHaveValue('')
    await expect(page.locator('.picker-popover')).toBeVisible()
    await expect(page.locator('.picker-item')).toHaveCount(all)
    await expect(clear).toHaveCount(0)
    await caretIsIn(page, input)

    await measureClear(page, 'picker', input, page.locator('.picker-search-box'), clear)

    // No Tab stop: Tab from the field never lands on the cross.
    await page.keyboard.type('zz')
    await expect(clear).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(clear).not.toBeFocused()
    expect(await clear.getAttribute('tabindex')).toBe('-1')
  } finally {
    await ws.close()
  }
})

test('the Graph\'s find: the cross empties the field and keeps the caret', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await page.waitForTimeout(500)
    const input = page.locator('.graph-search-input')
    const clear = page.locator('.graph-search-box .input-clear')
    await expect(clear).toHaveCount(0)
    await input.fill('Write')
    await expect(clear).toBeVisible()
    await clear.click()
    await expect(input).toHaveValue('')
    await expect(clear).toHaveCount(0)
    await caretIsIn(page, input)
    await measureClear(page, 'graph', input, page.locator('.graph-search-box'), clear)
  } finally {
    await ws.close()
  }
})

test('a search clause\'s text box: the cross empties the clause as typing it away does', async () => {
  const stamp = '[2026-11-27 Fri 09:00]'
  const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n${extra}:END:\n`
  const SEARCH = 'fc000000-0000-4000-a000-000000000001'
  const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Clauses
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"apple"}]}}\n')}*** apple one
${drawer('fc000000-0000-4000-a000-000000000002')}*** pear one
${drawer('fc000000-0000-4000-a000-000000000003')}`
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    const input = page.locator('.search-setup-panel .search-clause-input').first()
    const clear = page.locator('.search-setup-panel .input-box > .input-clear').first()
    await expect(input).toHaveValue('apple')
    await expect(clear).toBeVisible()
    await clear.click()
    await expect(input).toHaveValue('')
    await expect(clear).toHaveCount(0)
    await caretIsIn(page, input)
    // The clause is a field of the panel's row: the box keeps the row's layout.
    const box = await page.locator('.search-setup-panel .input-box').first().boundingBox()
    expect(present(box).height).toBeGreaterThanOrEqual(24)
    await measureClear(page, 'clause', input, page.locator('.search-setup-panel .input-box').first(), clear)
  } finally {
    await ws.close()
  }
})
