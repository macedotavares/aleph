// A bullet's states are one ladder (D30 and D33, revised 2026-10-10 on
// Miguel's answers of 2026-10-09 and 10): every tinted glyph rests one step
// lighter and stands at the tint, a tagged search node's magnifier the same
// colour as a tagged row's dot. Search nodes used to rest at the full tint,
// far more vivid than the dot beside them, and stand duller than they rested.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const SEARCH = 'bs000000-0000-4000-a000-000000000001'
const PLAIN = 'bs000000-0000-4000-a000-000000000002'
const TAG = 'bs000000-0000-4000-a000-000000000010'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf  :reading:
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Dune  :reading:
${drawer(PLAIN)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** reading
${drawer(TAG, ':COLOR: green\n')}`

/** The computed colour of a row's bullet, as lightness and chroma in OKLab. */
async function bulletLC(page: Page, id: string): Promise<{ l: number; c: number }> {
  return page.evaluate((id) => {
    const el = document.querySelector(`.outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`) as HTMLElement
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = getComputedStyle(el).color
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
    const [R, G, B] = [lin(r!), lin(g!), lin(b!)]
    const l_ = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m_ = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s_ = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
    const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
    const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
    return { l: L, c: Math.hypot(a, bb) }
  }, id)
}

test('a tagged search node\'s magnifier rests and stands as a tagged dot does', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const search = page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"]`).first()
    const plain = page.locator(`.outline-item-row[data-row-block-id="${PLAIN}"]`).first()
    await expect(search.locator('.outline-item-bullet')).toHaveAttribute('data-glyph', 'search')

    const lineRest = await bulletLC(page, SEARCH)
    const dotRest = await bulletLC(page, PLAIN)
    // Both rest in the same mixed step.
    expect(Math.abs(lineRest.c - dotRest.c)).toBeLessThan(0.005)
    expect(Math.abs(lineRest.l - dotRest.l)).toBeLessThan(0.01)

    await search.locator('.block-editor-input').first().click()
    await expect(search).toHaveClass(/outline-item-row/)
    const lineActive = await bulletLC(page, SEARCH)
    // Standing, it takes the full tint, up from its rest.
    expect(lineActive.c).toBeGreaterThan(lineRest.c + 0.02)

    await plain.locator('.block-editor-input').first().click()
    const dotActive = await bulletLC(page, PLAIN)
    // The dot stands at the full tint, up from its rest.
    expect(dotActive.c).toBeGreaterThan(dotRest.c)
  } finally {
    await ws.close()
  }
})
