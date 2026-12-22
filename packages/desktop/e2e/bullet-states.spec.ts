// A bullet's states are one ladder (D30 and D33, revised 2026-10-11 on
// the Inbox of that day): every glyph, plain or tinted, rests and
// stands at the same steps' lightness, a tinted one in the tint's hue and
// chroma, and a line glyph (the magnifier) one step up from a solid one. A
// tinted glyph used to rest one step lighter than a plain one, the tint
// mixed into the surface, and read far fainter.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const SEARCH = 'bs000000-0000-4000-a000-000000000001'
const PLAIN = 'bs000000-0000-4000-a000-000000000002'
const TAG = 'bs000000-0000-4000-a000-000000000010'
const BARE_SEARCH = 'bs000000-0000-4000-a000-000000000003'
const BARE = 'bs000000-0000-4000-a000-000000000004'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf  :reading:
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Dune  :reading:
${drawer(PLAIN)}*** Plain list
${drawer(BARE_SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Plain row
${drawer(BARE)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** reading
${drawer(TAG, ':COLOR: green\n')}`

/** The computed colour of a row's bullet, as lightness and chroma in OKLab. */
async function bulletLC(page: Page, id: string): Promise<{ l: number; c: number }> {
  return page.evaluate((id) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage(document.querySelector<HTMLElement>(`.outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = inPage(canvas.getContext('2d', { willReadFrequently: true }))
    ctx.fillStyle = getComputedStyle(el).color
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
    const [R, G, B] = [lin(inPage(r)), lin(inPage(g)), lin(inPage(b))]
    const l_ = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m_ = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s_ = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
    const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
    const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
    return { l: L, c: Math.hypot(a, bb) }
  }, id)
}

/** A row's bullet's lightness, from its computed `oklch()`: exact, where a canvas clips a colour outside sRGB. */
async function bulletL(page: Page, id: string): Promise<number> {
  const bullet = page.locator(`.outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`).first()
  // A bullet's colour fades over `quick` since 2026-12-12: read it once the fade ends, or the colour is a mid-fade oklab().
  await expect.poll(() => bullet.evaluate((el) => el.getAnimations().length)).toBe(0)
  const color = await bullet.evaluate((el) => getComputedStyle(el).color)
  const l = /^oklch\(([\d.]+) /.exec(color)
  expect(l, `${color} is an oklch() colour`).not.toBeNull()
  return Number(present(l)[1])
}

test('a tagged bullet stands as bright as a plain one: dot and magnifier, at rest and active', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const search = page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"]`).first()
    await expect(search.locator('.outline-item-bullet')).toHaveAttribute('data-glyph', 'search')
    await page.mouse.move(0, 0)

    // At rest: the tagged dot at the plain dot's lightness, in the tint; the
    // magnifiers one step up, tagged as plain.
    const dotRest = await bulletL(page, PLAIN)
    expect(dotRest).toBeCloseTo(await bulletL(page, BARE), 4)
    expect((await bulletLC(page, PLAIN)).c).toBeGreaterThan((await bulletLC(page, BARE)).c + 0.05)
    const lineRest = await bulletL(page, SEARCH)
    expect(lineRest).toBeCloseTo(await bulletL(page, BARE_SEARCH), 4)
    expect(Math.abs(lineRest - dotRest)).toBeGreaterThan(0.05)

    // Active, the row holding focus: one step on, tagged as plain.
    await search.locator('.block-editor-input').first().click()
    const lineActive = await bulletL(page, SEARCH)
    await page.locator(`.outline-item-row[data-row-block-id="${BARE_SEARCH}"] .block-editor-input`).first().click()
    expect(lineActive).toBeCloseTo(await bulletL(page, BARE_SEARCH), 4)
    await page.locator(`.outline-item-row[data-row-block-id="${PLAIN}"] .block-editor-input`).first().click()
    const dotActive = await bulletL(page, PLAIN)
    await page.locator(`.outline-item-row[data-row-block-id="${BARE}"] .block-editor-input`).first().click()
    expect(dotActive).toBeCloseTo(await bulletL(page, BARE), 4)
    expect(Math.abs(dotActive - dotRest)).toBeGreaterThan(0.05)
  } finally {
    await ws.close()
  }
})

// A search node with no results folds its query panel alone: its bullet draws
// no disc, as a row with nothing under it draws none (#1667). With results
// the folded bullet draws it.
test('a folded search node draws its disc only when it has results', async () => {
  const none = 'bs000000-0000-4000-a000-000000000021'
  const some = 'bs000000-0000-4000-a000-000000000022'
  const org = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Nothing found
${drawer(none, ':KIND: search\n:QUERY: {"filter":{"kind":"text","text":"zzqxnomatch"}}\n')}*** Needle row
${drawer(some, ':KIND: search\n:QUERY: {"filter":{"kind":"text","text":"needle"}}\n')}*** A needle in a haystack
${drawer('bs000000-0000-4000-a000-000000000023')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`
  const ws = await launchWith(org)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const bulletOf = (id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first().locator('.outline-item-bullet')
    // Fold both, whatever state each opened in.
    for (const id of [none, some]) {
      await expect(bulletOf(id)).toBeVisible()
      if ((await bulletOf(id).getAttribute('data-collapsed')) === null) {
        await bulletOf(id).click()
      }
    }
    await expect(bulletOf(some).locator('.outline-item-bullet-halo')).toHaveCount(1)
    await expect(bulletOf(some)).toHaveAttribute('data-collapsed', '')
    await expect(bulletOf(none).locator('.outline-item-bullet-halo')).toHaveCount(0)
    await expect(bulletOf(none)).not.toHaveAttribute('data-collapsed', '')
  } finally {
    await ws.close()
  }
})
