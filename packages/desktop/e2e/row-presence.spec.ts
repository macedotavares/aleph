// Rows an edit brings fade in; rows it takes away leave a space that closes
// (docs/plans/u3b-rows-undo-views.md, item 2; design-system D43).
//
// Each case records the outline on every animation frame: each row's top
// and opacity, the stand-ins left by rows that went (`.row-leave`), and how
// many pictures were made. The pictures play in closed shadow roots, which
// no lookup reaches, so `attachShadow` is counted on the way in.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const BRAVO = 'rp000000-0000-4000-a000-000000000001'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Bravo one
${drawer(BRAVO)}**** b1
**** b2
*** Charlie
*** Delta four
*** Echo
`

interface Frame {
  rows: Array<{ text: string; top: number; opacity: number }>
  standIns: number[]
  pictures: number
}

/** Runs in the page: wraps `attachShadow` to count the pictures made. */
async function countPictures(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __pictures?: number }
    if (w.__pictures !== undefined) return
    w.__pictures = 0
    const attach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init) {
      if ((this as Element).classList.contains('row-leave')) w.__pictures = (w.__pictures ?? 0) + 1
      return attach.call(this, init)
    }
  })
}

/** Records the outline on every frame for `ms` while `gesture` runs. */
async function record(page: Page, ms: number, gesture: () => Promise<void>): Promise<Frame[]> {
  const frames = page.evaluate((ms) => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise<Frame[]>((resolve) => {
    const out: Frame[] = []
    const start = performance.now()
    const tick = () => {
      const rows = [...document.querySelectorAll<HTMLElement>('.app-main .outline-item-row[data-placement-id]')].map((row) => {
        const item = inPage(row.closest<HTMLElement>('.outline-item'))
        return {
          text: (row.querySelector('.block-editor-input')?.textContent ?? '').trim(),
          top: Math.round(row.getBoundingClientRect().top),
          opacity: Math.round(parseFloat(getComputedStyle(item).opacity) * 100) / 100,
        }
      })
      const standIns = [...document.querySelectorAll<HTMLElement>('.row-leave')].map((s) => Math.round(s.getBoundingClientRect().height))
      out.push({ rows, standIns, pictures: (window as unknown as { __pictures: number }).__pictures })
      if (performance.now() - start < ms) requestAnimationFrame(tick)
      else resolve(out)
    }
    requestAnimationFrame(tick)
  }) }, ms)
  await page.waitForTimeout(30)
  await gesture()
  return frames
}

const texts = (f: Frame) => f.rows.map((r) => r.text)
const rowIn = (f: Frame, text: string) => f.rows.find((r) => r.text === text)

async function caretAt(page: Page, text: string, offset: number | 'end') {
  await page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first().click()
  await page.evaluate(([text, offset]) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => e.textContent === text))
    el.focus()
    const r = document.createRange()
    if (offset === 'end') { r.selectNodeContents(el); r.collapse(false) } else { r.setStart(inPage(el.firstChild), offset as number); r.collapse(true) }
    const s = inPage(getSelection())
    s.removeAllRanges()
    s.addRange(r)
  }, [text, offset] as const)
  await page.waitForTimeout(150)
}

async function open(): Promise<{ ws: Workspace; page: Page }> {
  const ws = await launchWith(SOURCE)
  await gotoSection(ws.page, 'Notebook')
  await countPictures(ws.page)
  return { ws, page: ws.page }
}

/** No row's top moves by more than `px` between two frames. */
function noJumps(frames: Frame[], text: string, px = 8) {
  const tops = frames.map((f) => rowIn(f, text)?.top).filter((t): t is number => t !== undefined)
  for (let i = 1; i < tops.length; i++) expect(Math.abs(present(tops[i]) - present(tops[i - 1])), `${text}: ${tops.join(',')}`).toBeLessThanOrEqual(px)
}

test.describe('rows arrive and leave', () => {
  test("Enter's new row fades in, and Backspace's space closes", async () => {
    const { ws, page } = await open()
    try {
      await caretAt(page, 'Charlie', 'end')
      const entering = await record(page, 450, () => page.keyboard.press('Enter'))
      const firstWithNew = present(entering.find((f) => f.rows.length === 6))
      expect(firstWithNew, JSON.stringify(entering.map(texts))).toBeDefined()
      const fresh = present(firstWithNew.rows.find((r) => r.text === ''))
      expect(fresh.opacity).toBeLessThan(0.6)
      expect(present(present(entering[entering.length - 1]).rows.find((r) => r.text === '')).opacity).toBe(1)
      noJumps(entering, 'Delta four', 12)

      await page.waitForTimeout(200)
      const before = present(rowIn(present(entering[entering.length - 1]), 'Delta four')).top
      const leaving = await record(page, 600, () => page.keyboard.press('Backspace'))
      // The row is gone from every lookup at once; a stand-in holds its place.
      const firstGone = leaving.findIndex((f) => f.rows.length === 5)
      expect(firstGone).toBeGreaterThanOrEqual(0)
      expect(present(leaving[firstGone]).standIns.length).toBe(1)
      expect(present(rowIn(present(leaving[firstGone]), 'Delta four')).top).toBe(before)
      // The rows below rise with it, frame by frame, and it goes.
      noJumps(leaving, 'Delta four')
      const last = present(leaving[leaving.length - 1])
      expect(last.standIns).toEqual([])
      expect(present(rowIn(last, 'Delta four')).top).toBeLessThan(before - 20)
      expect(last.pictures).toBe(1)
    } finally {
      await ws.close()
    }
  })

  test("a split's tail and a Tab show no fade", async () => {
    const { ws, page } = await open()
    try {
      await caretAt(page, 'Delta four', 3)
      const split = await record(page, 300, () => page.keyboard.press('Enter'))
      for (const f of split) for (const r of f.rows) expect(r.opacity, `${r.text} in ${JSON.stringify(texts(f))}`).toBe(1)
      await expect(page.locator('.block-editor-input', { hasText: /^ta four$/ })).toHaveCount(1)

      await page.waitForTimeout(200)
      const tab = await record(page, 400, () => page.keyboard.press('Tab'))
      for (const f of tab) for (const r of f.rows) expect(r.opacity, r.text).toBe(1)
      expect(tab.every((f) => f.standIns.length === 0)).toBe(true)
    } finally {
      await ws.close()
    }
  })

  test('undo brings a deleted row back with a fade, and redo takes it with a closing space', async () => {
    const { ws, page } = await open()
    try {
      await page.locator('.block-editor-input', { hasText: /^Charlie$/ }).click({ modifiers: ['ControlOrMeta'] })
      await page.waitForTimeout(150)
      const deleting = await record(page, 600, () => page.keyboard.press('Backspace'))
      expect(deleting.some((f) => f.standIns.length === 1)).toBe(true)
      noJumps(deleting, 'Delta four')

      await page.waitForTimeout(200)
      const undoing = await record(page, 450, () => page.keyboard.press('ControlOrMeta+z'))
      const back = present(undoing.find((f) => rowIn(f, 'Charlie') !== undefined))
      expect(present(rowIn(back, 'Charlie')).opacity).toBeLessThan(0.6)
      expect(present(rowIn(present(undoing[undoing.length - 1]), 'Charlie')).opacity).toBe(1)

      await page.waitForTimeout(200)
      const redoing = await record(page, 600, () => page.keyboard.press('ControlOrMeta+Shift+z'))
      expect(redoing.some((f) => f.standIns.length === 1)).toBe(true)
      noJumps(redoing, 'Delta four')
    } finally {
      await ws.close()
    }
  })

  test("a row deleted with its children open leaves as one picture", async () => {
    const { ws, page } = await open()
    try {
      await page.locator(`.outline-item-row[data-row-block-id="${BRAVO}"] .outline-item-bullet`).first().click()
      await page.waitForTimeout(400)
      await page.locator('.block-editor-input', { hasText: /^Bravo one$/ }).click({ modifiers: ['ControlOrMeta'] })
      await page.waitForTimeout(150)
      const deleting = await record(page, 600, () => page.keyboard.press('Backspace'))
      const gone = present(deleting.find((f) => rowIn(f, 'Bravo one') === undefined))
      expect(texts(gone)).not.toContain('b1')
      // One stand-in, three rows high (Bravo, b1, b2), and one picture.
      expect(gone.standIns.length).toBe(1)
      expect(present(gone.standIns[0])).toBeGreaterThan(70)
      expect(present(deleting[deleting.length - 1]).pictures).toBe(1)
      // 83 px close on the row spring: up to ~14 px a frame at its fastest.
      noJumps(deleting, 'Charlie', 20)
    } finally {
      await ws.close()
    }
  })

  test("a merge's leaving row closes as space alone, so its children never show twice", async () => {
    const { ws, page } = await open()
    try {
      // Charlie gets a child, then merges into Bravo one.
      await caretAt(page, 'Delta four', 0)
      await page.keyboard.press('Tab')
      await page.waitForTimeout(300)
      await caretAt(page, 'Charlie', 0)
      const merging = await record(page, 600, () => page.keyboard.press('Backspace'))
      for (const f of merging) {
        expect(texts(f).filter((t) => t === 'Delta four').length, JSON.stringify(texts(f))).toBeLessThanOrEqual(1)
      }
      expect(merging.some((f) => f.standIns.length === 1)).toBe(true)
      expect(present(merging[merging.length - 1]).pictures).toBe(0)
      // Echo's path isn't checked: the merge opens Bravo, whose children
      // grow on a fast-starting tween while Echo travels on the spring, so it
      // overshoots by about 16 px and settles.
    } finally {
      await ws.close()
    }
  })
})
