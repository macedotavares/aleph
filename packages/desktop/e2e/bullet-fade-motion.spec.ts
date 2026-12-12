// A bullet fades over `quick` when the pointer enters or leaves it, and the halo
// of a folded row fades in and out as the row opens and folds (backlog #152,
// your answer of 2026-12-02; Motion rule 2's bullet exception, rule 6).
//
// Read frame by frame, as the tag chip's spec does: the transitions are caught
// as they begin, paused, and set to times through their run; each frame is the
// computed colour or opacity and the pixel at the dot's centre. Both themes.
// Under reduced motion the fades stay at `quick` (rule 7).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const ROW = 'ba000000-0000-4000-a000-000000000a01'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Folded row
${drawer(ROW)}**** under it
`

const bulletOf = (page: Page) => page.locator(`.app-main .outline-item-row[data-row-block-id="${ROW}"]`).first().locator('.outline-item-bullet')

/** The sum of the red, green and blue of the pixel at a box's centre, with the page's animations left as they are (`pixelsIn` finishes them). */
async function centreOf(page: Page, b: { x: number; y: number; width: number; height: number }): Promise<number> {
  const x = Math.floor(b.x + b.width / 2)
  const y = Math.floor(b.y + b.height / 2)
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'device', animations: 'allow' })
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    if (!g) throw new Error('no canvas')
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, 1, 1).data
    return (d[0] ?? 0) + (d[1] ?? 0) + (d[2] ?? 0)
  }, png.toString('base64'))
}

interface Made {
  target: string
  property: string
  duration: number
  easing: string
}

/** Catches the bullet's transitions begun by `go`, pauses them, reads each of `times` ms into the run, then finishes them. */
async function run(page: Page, go: () => Promise<void>, times: number[]) {
  await go()
  const made = await page.evaluate(
    (row) =>
      new Promise<Made[]>((resolve) => {
        const bullet = document.querySelector(`.app-main .outline-item-row[data-row-block-id="${row}"] .outline-item-bullet`)
        if (!bullet) throw new Error('no bullet')
        let tries = 0
        const look = () => {
          const all = bullet.getAnimations({ subtree: true }).filter((a): a is CSSTransition => a instanceof CSSTransition)
          if (all.length === 0 && tries++ < 30) {
            requestAnimationFrame(look)
            return
          }
          Reflect.set(window, '__held', all)
          for (const a of all) a.pause()
          resolve(
            all.map((a) => {
              const e = a.effect as KeyframeEffect
              const t = e.target
              return {
                target: t instanceof Element && t.classList.contains('outline-item-bullet-halo') ? 'halo' : 'bullet',
                property: a.transitionProperty,
                duration: Number(e.getTiming().duration),
                easing: String(e.getTiming().easing),
              }
            }),
          )
        }
        look()
      }),
    ROW,
  )
  const frames: Array<{ colour: string; halo: number; dot: number }> = []
  for (const t of times) {
    await page.evaluate((t) => {
      for (const a of Reflect.get(window, '__held') as Animation[]) a.currentTime = t
    }, t)
    const state = await page.evaluate((row) => {
      const bullet = document.querySelector(`.app-main .outline-item-row[data-row-block-id="${row}"] .outline-item-bullet`)
      const halo = bullet?.querySelector('.outline-item-bullet-halo')
      return { colour: bullet ? getComputedStyle(bullet).color : '', halo: halo ? parseFloat(getComputedStyle(halo).opacity) : -1 }
    }, ROW)
    const b = present(await bulletOf(page).boundingBox())
    frames.push({ ...state, dot: await centreOf(page, b) })
  }
  await page.evaluate(() => {
    for (const a of Reflect.get(window, '__held') as Animation[]) a.finish()
  })
  return { made, frames }
}

const quickOf = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.transitionDuration = 'var(--motion-quick)'
    document.body.appendChild(probe)
    const s = parseFloat(getComputedStyle(probe).transitionDuration) * 1000
    probe.remove()
    return s
  })

const monotone = (xs: number[], dir: 1 | -1) => xs.every((x, i) => i === 0 || (x - present(xs[i - 1])) * dir >= -1e-6)
const times = [0, 30, 60, 90, 120]

for (const scheme of ['light', 'dark'] as const) {
  test(`a bullet fades on the pointer, and a halo as its row opens and folds (${scheme})`, async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'no-preference' })
      await gotoSection(page, 'Notebook')
      await expect(bulletOf(page)).toHaveAttribute('data-collapsed', '')
      await page.mouse.move(2, 2)
      await page.waitForTimeout(400)
      const quick = await quickOf(page)
      expect(quick).toBe(120)
      await expect(bulletOf(page).locator('.outline-item-bullet-halo')).toHaveCSS('opacity', '0.3')

      // In: the pointer on the bullet. The colour steps up the ladder over quick.
      const b = present(await bulletOf(page).boundingBox())
      const into = await run(page, () => page.mouse.move(b.x + b.width / 2, b.y + b.height / 2), times)
      const colour = into.made.filter((a) => a.target === 'bullet' && a.property === 'color')
      expect(colour, 'the bullet colour transitions on hover').toHaveLength(1)
      expect(present(colour[0]).duration).toBe(quick)
      expect(present(colour[0]).easing).not.toBe('linear')
      expect(into.frames[0]?.colour).not.toBe(into.frames[4]?.colour)
      expect(into.frames[2]?.colour, 'mid-run is between the ends').not.toBe(into.frames[0]?.colour)
      expect(into.frames[2]?.colour).not.toBe(into.frames[4]?.colour)
      const dots = into.frames.map((f) => f.dot)
      expect(monotone(dots, scheme === 'light' ? -1 : 1), `the dot's pixels step one way: ${String(dots)}`).toBe(true)
      expect(Math.abs(present(dots[2]) - present(dots[0])), 'pixels have moved by mid-run').toBeGreaterThan(3)
      expect(Math.abs(present(dots[4]) - present(dots[2])), 'and move on after it').toBeGreaterThan(0)

      // Out: the pointer leaves, and the colour returns.
      await page.waitForTimeout(250)
      const out = await run(page, () => page.mouse.move(2, 2), times)
      expect(out.made.filter((a) => a.property === 'color' && a.duration === quick)).toHaveLength(1)
      expect(Math.abs(present(out.frames[0]).dot - present(into.frames[4]).dot), 'out starts where in ended').toBeLessThanOrEqual(2)
      expect(Math.abs(present(out.frames[4]).dot - present(into.frames[0]).dot), 'out ends where in began').toBeLessThanOrEqual(2)
      expect(out.frames[2]?.colour).not.toBe(out.frames[0]?.colour)
      expect(out.frames[2]?.colour).not.toBe(out.frames[4]?.colour)
      await page.waitForTimeout(250)

      // The row opens: the halo fades out over quick.
      // The pointer rests on the bullet first, so only the fold's own transitions run.
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await page.waitForTimeout(250)
      const opens = await run(page, () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2), times)
      const gone = opens.made.filter((a) => a.target === 'halo' && a.property === 'opacity')
      expect(gone, 'the halo fades on opening').toHaveLength(1)
      expect(present(gone[0]).duration).toBe(quick)
      const o = opens.frames.map((f) => f.halo)
      expect(monotone(o, -1), `the halo fades out: ${String(o)}`).toBe(true)
      expect(present(o[0])).toBeCloseTo(0.3, 2)
      expect(present(o[2])).toBeGreaterThan(0)
      expect(present(o[2])).toBeLessThan(0.3)
      expect(present(o[4])).toBeCloseTo(0, 2)
      await page.waitForTimeout(300)

      // The row folds: the halo fades in.
      const b2 = present(await bulletOf(page).boundingBox())
      const folds = await run(page, () => page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2), times)
      const back = folds.frames.map((f) => f.halo)
      expect(folds.made.filter((a) => a.target === 'halo' && a.property === 'opacity')).toHaveLength(1)
      expect(monotone(back, 1), `the halo fades in: ${String(back)}`).toBe(true)
      expect(present(back[0])).toBeCloseTo(0, 2)
      expect(present(back[2])).toBeGreaterThan(0)
      expect(present(back[2])).toBeLessThan(0.3)
      expect(present(back[4])).toBeCloseTo(0.3, 2)
    } finally {
      await ws.close()
    }
  })
}

test('under reduced motion the bullet and the halo still fade at quick', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gotoSection(page, 'Notebook')
    await expect(bulletOf(page)).toHaveAttribute('data-collapsed', '')
    await page.mouse.move(2, 2)
    await page.waitForTimeout(400)
    const b = present(await bulletOf(page).boundingBox())
    const into = await run(page, () => page.mouse.move(b.x + b.width / 2, b.y + b.height / 2), [0, 60, 120])
    const colour = into.made.filter((a) => a.property === 'color')
    expect(colour).toHaveLength(1)
    expect(present(colour[0]).duration).toBe(120)
    expect(into.frames[1]?.colour).not.toBe(into.frames[0]?.colour)
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(300)
    const opens = await run(page, () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2), [0, 60, 120])
    expect(opens.made.filter((a) => a.target === 'halo' && a.property === 'opacity' && a.duration === 120)).toHaveLength(1)
  } finally {
    await ws.close()
  }
})
