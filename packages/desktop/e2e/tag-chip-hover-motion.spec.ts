// A tag chip's hover animates between its two states (TASKS.md, Styling: your
// three rows of 2026-11-25; design-system D27, revised for motion): the
// coloured fill shrinks to the right, the tag icon shrinks to nothing as it
// fades out, and the cross grows from nothing as it fades in. Leaving runs the
// reverse. Ambient state tweens on `--motion-quick` (Motion, rule 6); under
// reduced motion the travel and the scale stop and the fades stay (rule 7).
//
// The transition is read frame by frame: the hover's transitions are paused
// and set to the times through their run, and each frame is a screenshot's
// pixels (the fill's left edge) with the icon's and the cross's computed
// opacity and scale. Both themes. The end states are the old hover's: the fill
// starts where the icon's slot ends, the cross in the icon's place, the chip
// keeping its width.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { inkIn, textInk, type Ink } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-25 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A plain row  :sun:
${drawer('ac000000-0000-4000-a000-0000000000f1')}`

type Rgb = readonly [number, number, number]

const chipOf = (page: Page) => page.locator('.app-main .outline-item-row', { hasText: 'A plain row' }).locator('.block-tag', { hasText: 'sun' }).first()

/** The pixels of a clip at the device's scale, with the page's animations left running as they are. */
async function grab(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const x = Math.floor(clip.x)
  const y = Math.floor(clip.y)
  const area = { x, y, width: Math.ceil(clip.x + clip.width) - x, height: Math.ceil(clip.y + clip.height) - y }
  const png = await page.screenshot({ clip: area, scale: 'device', caret: 'initial', animations: 'allow' })
  const read = await page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, data: Array.from(g.getImageData(0, 0, bitmap.width, bitmap.height).data) }
  }, png.toString('base64'))
  const scale = read.width / area.width
  const at = (cssX: number, cssY: number): Rgb => {
    const px = Math.min(read.width - 1, Math.max(0, Math.floor((cssX - x) * scale)))
    const py = Math.min(read.height - 1, Math.max(0, Math.floor((cssY - y) * scale)))
    const i = (py * read.width + px) * 4
    return [present(read.data[i]), present(read.data[i + 1]), present(read.data[i + 2])]
  }
  return { x, y, scale, at, width: read.width }
}

const diff = (a: Rgb, b: Rgb) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

interface Box { x: number; y: number; width: number; height: number }

/** The slot the tag icon and the cross share, from the icon's box, which never moves. */
const slotOf = async (chip: Locator): Promise<Box> => present(await chip.locator('.block-tag-icon').boundingBox())

interface Frame {
  /** The fill's left edge, in CSS px from the chip's left: computed, and read off the pixels. */
  fillLeft: number
  edge: number
  icon: { opacity: number; scale: number }
  cross: { opacity: number; scale: number }
}

/** What the chip's parts compute to now. */
const computed = (chip: Locator) => chip.evaluate((el) => {
  const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
  const scaleOf = (e: Element) => {
    const t = getComputedStyle(e).transform
    return t === 'none' ? 1 : parseFloat(t.slice(t.indexOf('(') + 1))
  }
  const icon = inPage(el.querySelector('.block-tag-icon'))
  const cross = inPage(el.querySelector('.block-tag-remove'))
  return {
    fillLeft: parseFloat(getComputedStyle(el, '::before').left) || 0,
    icon: { opacity: parseFloat(getComputedStyle(icon).opacity), scale: scaleOf(icon) },
    cross: { opacity: parseFloat(getComputedStyle(cross).opacity), scale: scaleOf(cross) },
  }
})

/** The fill's left edge on the pixels, along a row above the icon's glyph, in CSS px from the chip's left. */
async function edgeOf(page: Page, chip: Locator, minDiff: number): Promise<number> {
  const b = present(await chip.boundingBox())
  const shot = await grab(page, { x: b.x - 6, y: b.y - 2, width: b.width + 12, height: b.height + 4 })
  const row = b.y + 2.5
  const ground = shot.at(b.x - 4, row)
  for (let x = b.x; x < b.x + b.width; x += 1 / shot.scale) {
    if (diff(shot.at(x, row), ground) >= minDiff) return x - b.x
  }
  return b.width
}

/**
 * Starts the move (`go` hovers or leaves), catches the hover's transitions as
 * they begin, pauses them, and reads the frames at `times` ms into their run,
 * then lets them finish. Returns the animations' makeup and the frames.
 */
async function run(page: Page, chip: Locator, go: () => Promise<void>, times: number[], minDiff: number) {
  await go()
  const made = await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise<Array<{ target: string; pseudo: string | null; property: string; duration: number; easing: string }>>((resolve) => {
    const chip = inPage(document.querySelector('.app-main .block-tag'))
    let frames = 0
    const look = () => {
      const all = chip.getAnimations({ subtree: true }).filter((a): a is CSSTransition => a instanceof CSSTransition)
      if (all.length === 0 && frames++ < 30) { requestAnimationFrame(look); return }
      ;(window as unknown as { __held: Animation[] }).__held = all
      for (const a of all) a.pause()
      resolve(all.map((a) => {
        const e = a.effect as KeyframeEffect
        return {
          target: ((e.target as Element).getAttribute('class') ?? '').split(' ').find((c) => c.startsWith('block-tag')) ?? '',
          pseudo: e.pseudoElement,
          property: a.transitionProperty,
          duration: Number(e.getTiming().duration),
          easing: String(e.getTiming().easing),
        }
      }))
    }
    look()
  }) })
  const frames: Frame[] = []
  for (const t of times) {
    await page.evaluate((t) => {
      for (const a of (window as unknown as { __held: Animation[] }).__held) a.currentTime = t
    }, t)
    const now = await computed(chip)
    frames.push({ ...now, edge: await edgeOf(page, chip, minDiff) })
  }
  await page.evaluate(() => {
    for (const a of (window as unknown as { __held: Animation[] }).__held) a.finish()
  })
  return { made, frames }
}

const nonIncreasing = (xs: number[]) => xs.every((x, i) => i === 0 || x <= present(xs[i - 1]) + 1e-6)
const nonDecreasing = (xs: number[]) => xs.every((x, i) => i === 0 || x >= present(xs[i - 1]) - 1e-6)

for (const scheme of ['light', 'dark'] as const) {
  test(`the fill, the icon and the cross animate between the two states, in and out (${scheme})`, async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'no-preference' })
      await gotoSection(page, 'Notebook')
      const chip = chipOf(page)
      await expect(chip).toBeVisible()
      await page.mouse.move(2, 2)
      await page.waitForTimeout(400)

      const quick = await page.evaluate(() => {
        const probe = document.createElement('span')
        probe.style.transitionDuration = 'var(--motion-quick)'
        document.body.appendChild(probe)
        const s = parseFloat(getComputedStyle(probe).transitionDuration) * 1000
        probe.remove()
        return s
      })
      expect(quick).toBe(120)

      const slot = await slotOf(chip)
      const box = present(await chip.boundingBox())
      const slotEnd = slot.x + slot.width - box.x
      const rest = await grab(page, { x: box.x - 6, y: box.y - 2, width: box.width + 12, height: box.height + 4 })
      const ground = rest.at(box.x - 4, box.y + 2.5)
      const fill = rest.at(box.x + box.width - 2, box.y + box.height / 2)
      // How far the fill's colour is from the ground it sits on: half of it is the edge's mark.
      const minDiff = Math.max(2, diff(fill, ground) / 2)
      expect(diff(fill, ground), 'the fill shows against the ground').toBeGreaterThan(4)
      // The corner's rounding moves the edge on the row read: the offset at rest, where the fill starts at 0.
      const offset = await edgeOf(page, chip, minDiff)

      // The ink at rest: the tag icon and the name, centred on the lowercase letters within 0.75px.
      const name = await textInk(page, chip.locator('.block-tag-name'), 'sun')
      const centre = (i: Ink) => (i.top + i.bottom) / 2
      const iconInk = await inkIn(page, slot)
      expect(iconInk, 'the tag icon draws').not.toBeNull()
      expect(Math.abs(centre(present(iconInk)) - centre(name)), `the tag icon ${centre(present(iconInk)).toFixed(2)} on the name ${centre(name).toFixed(2)} at rest`).toBeLessThanOrEqual(0.75)
      const iconWidth = present(iconInk).right - present(iconInk).left
      expect(computedAt(await computed(chip))).toEqual({ fill: 0, icon: [1, 1], cross: [0, 0] })

      // In: the pointer on the chip's name.
      const times = [0, 30, 60, 90, 120]
      const into = await run(page, chip, () => chip.locator('.block-tag-name').hover(), times, minDiff)
      const byProperty = (property: string) => into.made.filter((a) => a.property === property)
      for (const [target, pseudo, property] of [
        ['block-tag', '::before', 'left'],
        ['block-tag-icon', null, 'opacity'],
        ['block-tag-icon', null, 'transform'],
        ['block-tag-remove', null, 'opacity'],
        ['block-tag-remove', null, 'transform'],
      ] as const) {
        const found = into.made.filter((a) => a.target === target && a.pseudo === pseudo && a.property === property)
        expect(found, `${target}${pseudo ?? ''} ${property} transitions on hover`).toHaveLength(1)
        expect(present(found[0]).duration, `${property} runs on --motion-quick`).toBe(quick)
        expect(present(found[0]).easing, `${property} eases out`).not.toBe('linear')
      }
      expect(byProperty('left')).toHaveLength(1)

      const f = into.frames
      expect(f.map((x) => x.fillLeft)).toEqual(expect.arrayContaining([0]))
      expect(nonDecreasing(f.map((x) => x.fillLeft)), `the fill's left edge moves right: ${String(f.map((x) => x.fillLeft.toFixed(1)))}`).toBe(true)
      expect(present(f[0]).fillLeft).toBeCloseTo(0, 1)
      expect(present(f[2]).fillLeft, 'mid-run the edge is between its ends').toBeGreaterThan(slotEnd * 0.3)
      expect(present(f[2]).fillLeft).toBeLessThan(slotEnd)
      expect(present(f[4]).fillLeft).toBeCloseTo(slotEnd, 1)
      // The same edge, read from the pixels.
      expect(nonDecreasing(f.map((x) => x.edge)), `the edge on the pixels moves right: ${String(f.map((x) => x.edge.toFixed(1)))}`).toBe(true)
      for (const x of f) expect(Math.abs(x.edge - offset - x.fillLeft), `the pixel edge ${x.edge} against ${x.fillLeft} + ${offset}`).toBeLessThanOrEqual(1)
      expect(present(f[2]).edge - present(f[0]).edge, 'the pixels have moved by mid-run').toBeGreaterThan(2)

      expect(nonIncreasing(f.map((x) => x.icon.opacity)), 'the icon fades out').toBe(true)
      expect(nonIncreasing(f.map((x) => x.icon.scale)), 'the icon shrinks').toBe(true)
      expect(present(f[0]).icon).toEqual({ opacity: 1, scale: 1 })
      expect(present(f[2]).icon.opacity).toBeGreaterThan(0)
      expect(present(f[2]).icon.opacity).toBeLessThan(1)
      expect(present(f[2]).icon.scale).toBeGreaterThan(0)
      expect(present(f[2]).icon.scale).toBeLessThan(1)
      expect(present(f[4]).icon).toEqual({ opacity: 0, scale: 0 })

      expect(nonDecreasing(f.map((x) => x.cross.opacity)), 'the cross fades in').toBe(true)
      expect(nonDecreasing(f.map((x) => x.cross.scale)), 'the cross grows').toBe(true)
      expect(present(f[0]).cross).toEqual({ opacity: 0, scale: 0 })
      expect(present(f[2]).cross.opacity).toBeGreaterThan(0)
      expect(present(f[2]).cross.opacity).toBeLessThan(1)
      expect(present(f[2]).cross.scale).toBeGreaterThan(0)
      expect(present(f[2]).cross.scale).toBeLessThan(1)
      expect(present(f[4]).cross).toEqual({ opacity: 1, scale: 1 })

      // The end state is the old hover's: the fill from the slot's end, the cross in the icon's place,
      // the name and the width where they were.
      await page.waitForTimeout(250)
      const end = await grab(page, { x: box.x - 6, y: box.y - 2, width: box.width + 12, height: box.height + 4 })
      const hovered = present(await chip.boundingBox())
      expect(hovered.width).toBeCloseTo(box.width, 0)
      expect(diff(end.at(box.x + box.width - 2, box.y + box.height / 2), fill), 'the fill keeps its colour').toBeLessThanOrEqual(2)
      expect(diff(end.at(box.x + 1.5, box.y + box.height / 2), ground), 'ground where the icon stood, left of the fill').toBeLessThanOrEqual(2)
      expect(diff(end.at(box.x + slotEnd + 1.5, box.y + box.height - 3), fill), 'the fill after the slot').toBeLessThanOrEqual(2)
      const crossBox = present(await chip.locator('.block-tag-remove').boundingBox())
      expect(crossBox.x).toBeCloseTo(slot.x, 0)
      expect(crossBox.width).toBeCloseTo(slot.width, 0)
      const crossInk = await inkIn(page, { x: crossBox.x + 1, y: crossBox.y + 1, width: crossBox.width - 2, height: crossBox.height - 2 })
      expect(crossInk, 'the cross draws').not.toBeNull()
      expect(Math.abs(centre(present(crossInk)) - centre(name)), `the cross ${centre(present(crossInk)).toFixed(2)} on the name ${centre(name).toFixed(2)} at the end of the hover`).toBeLessThanOrEqual(0.75)
      expect(Math.abs((present(crossInk).left + present(crossInk).right) / 2 - (present(iconInk).left + present(iconInk).right) / 2), 'the cross on the icon\'s centre').toBeLessThanOrEqual(0.75)
      expect(iconWidth).toBeGreaterThan(5)

      // Out: the reverse.
      const out = await run(page, chip, () => page.mouse.move(2, 2), times, minDiff)
      const g = out.frames
      expect(out.made.filter((a) => a.property === 'left' && a.pseudo === '::before')).toHaveLength(1)
      expect(out.made.filter((a) => ['opacity', 'transform'].includes(a.property)).every((a) => a.duration === quick)).toBe(true)
      expect(nonIncreasing(g.map((x) => x.fillLeft)), 'the fill grows back to the left').toBe(true)
      expect(nonIncreasing(g.map((x) => x.edge)), 'the edge on the pixels goes back left').toBe(true)
      expect(present(g[0]).fillLeft).toBeCloseTo(slotEnd, 1)
      expect(present(g[4]).fillLeft).toBeCloseTo(0, 1)
      expect(nonDecreasing(g.map((x) => x.icon.opacity)) && nonDecreasing(g.map((x) => x.icon.scale)), 'the icon returns').toBe(true)
      expect(nonIncreasing(g.map((x) => x.cross.opacity)) && nonIncreasing(g.map((x) => x.cross.scale)), 'the cross leaves').toBe(true)
      expect(present(g[2]).icon.scale).toBeGreaterThan(0)
      expect(present(g[2]).icon.scale).toBeLessThan(1)
      expect(present(g[2]).cross.scale).toBeGreaterThan(0)
      expect(present(g[2]).cross.scale).toBeLessThan(1)
      expect(present(g[4]).icon).toEqual({ opacity: 1, scale: 1 })
      expect(present(g[4]).cross).toEqual({ opacity: 0, scale: 0 })

      // Back at rest, the tag icon is as it was, and the chip is whole.
      await page.waitForTimeout(250)
      const again = await inkIn(page, slot)
      expect(again, 'the tag icon draws again').not.toBeNull()
      expect(Math.abs(centre(present(again)) - centre(name)), `the tag icon ${centre(present(again)).toFixed(2)} on the name ${centre(name).toFixed(2)} after the hover`).toBeLessThanOrEqual(0.75)
      expect(Math.abs((present(again).left + present(again).right) / 2 - (present(iconInk).left + present(iconInk).right) / 2)).toBeLessThanOrEqual(0.5)
      const after = await grab(page, { x: box.x - 6, y: box.y - 2, width: box.width + 12, height: box.height + 4 })
      expect(diff(after.at(box.x + 1.5, box.y + box.height / 2), fill), 'the fill whole again').toBeLessThanOrEqual(2)
    } finally {
      await ws.close()
    }
  })
}

/** A frame's three states as the tests compare them. */
function computedAt(c: { fillLeft: number; icon: { opacity: number; scale: number }; cross: { opacity: number; scale: number } }) {
  return { fill: c.fillLeft, icon: [c.icon.opacity, c.icon.scale], cross: [c.cross.opacity, c.cross.scale] }
}

test('under reduced motion the travel and the scale stop and the fades stay at quick', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gotoSection(page, 'Notebook')
    const chip = chipOf(page)
    await expect(chip).toBeVisible()
    await page.mouse.move(2, 2)
    await page.waitForTimeout(400)
    const into = await run(page, chip, () => chip.locator('.block-tag-name').hover(), [0, 60, 120], 4)
    const properties = into.made.map((a) => a.property)
    expect(properties, 'the icon and the cross fade').toEqual(expect.arrayContaining(['opacity']))
    expect(properties, 'the fill does not travel').not.toContain('left')
    expect(properties, 'nothing scales').not.toContain('transform')
    for (const a of into.made.filter((x) => x.property === 'opacity')) expect(a.duration).toBe(120)
    // At once: the fill from the slot's end and the cross at full size, fading in.
    expect(present(into.frames[0]).fillLeft).toBeCloseTo(17, 1)
    expect(present(into.frames[0]).cross.scale).toBe(1)
    expect(present(into.frames[0]).icon.scale).toBe(1)
    expect(present(into.frames[0]).cross.opacity).toBe(0)
    expect(present(into.frames[1]).cross.opacity).toBeGreaterThan(0)
    expect(present(into.frames[1]).cross.opacity).toBeLessThan(1)
    expect(present(into.frames[2]).cross.opacity).toBe(1)
    expect(present(into.frames[2]).icon.opacity).toBe(0)
  } finally {
    await ws.close()
  }
})
