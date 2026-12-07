// Rows moved together never overlap on the way (a jump of two children,
// 2026-10-10). A moved row keeps its `layoutId` and morphs from where it
// was; motion measured it as it unmounted, and React removes deleted
// siblings one at a time, so the second of two rows Tab moved together
// measured itself one row too high and started its morph over the first.
// The bump that travels now snapshots every row before its commit
// (lib/row-layout-group.ts).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TESTE = 'sf000000-0000-4000-a000-000000000001'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** teste
${drawer(TESTE)}**** fica
*** um filho
*** dois filhos
*** tres filhos
** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

interface Frame { t: number; rows: Array<{ text: string; top: number; bottom: number }> }

/** On every frame for `ms`: each row's box, as drawn (transforms included). */
function sample(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<Frame[]>((resolve) => {
    const frames: Frame[] = []
    const start = performance.now()
    const tick = () => {
      const t = performance.now() - start
      const rows = [...document.querySelectorAll<HTMLElement>('.outline-item-row')].map((r) => {
        const b = r.getBoundingClientRect()
        return { text: (r.textContent ?? '').trim(), top: b.top, bottom: b.bottom }
      })
      frames.push({ t: Math.round(t), rows })
      if (t < ms) requestAnimationFrame(tick)
      else resolve(frames)
    }
    requestAnimationFrame(tick)
  }), ms)
}

/** In no frame does one of the named rows overlap another by more than a pixel. */
function expectNoOverlap(frames: Frame[], names: string[]) {
  for (const f of frames) {
    const boxes = f.rows.filter((r) => names.includes(r.text)).sort((a, b) => a.top - b.top)
    for (let i = 1; i < boxes.length; i++) {
      const above = present(boxes[i - 1])
      const below = present(boxes[i])
      expect(below.top, `t=${f.t}: "${below.text}" at ${below.top} over "${above.text}" ending at ${above.bottom}`).toBeGreaterThanOrEqual(above.bottom - 1)
    }
  }
}

const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: text }).first()

async function selectFrom(page: Page, text: string, more: number) {
  await editor(page, text).click()
  await page.keyboard.press('End')
  for (let i = 0; i <= more; i++) await page.keyboard.press('Shift+ArrowDown')
  await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(more + 1)
  await page.waitForTimeout(300)
}

test('two rows Tab moves together keep their distance, and Shift+Tab out again too', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const teste = page.locator(`.outline-item-row[data-row-block-id="${TESTE}"]`).first()
    const under = (id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
      .locator('xpath=..').locator('.outline-item-children .outline-item-row')
    // "teste" open, so "fica" is on screen and no row has to slide past it.
    await teste.locator('.outline-item-toggle').first().click()
    await expect(under(TESTE)).toHaveCount(1)
    await page.waitForTimeout(400)

    // Tab: "um filho" and "dois filhos" go under "teste", after "fica".
    await selectFrom(page, 'um filho', 1)
    const tab = sample(page, 600)
    await page.waitForTimeout(50)
    await page.keyboard.press('Tab')
    const tabFrames = await tab
    expectNoOverlap(tabFrames, ['fica', 'um filho', 'dois filhos', 'tres filhos'])
    await expect(under(TESTE)).toHaveCount(3)

    // Shift+Tab: the two leave "teste" while "fica" stays, so each is deleted
    // from its list on its own.
    await selectFrom(page, 'um filho', 1)
    const out = sample(page, 600)
    await page.waitForTimeout(50)
    await page.keyboard.press('Shift+Tab')
    const outFrames = await out
    expectNoOverlap(outFrames, ['fica', 'um filho', 'dois filhos', 'tres filhos'])
    await expect(under(TESTE)).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
