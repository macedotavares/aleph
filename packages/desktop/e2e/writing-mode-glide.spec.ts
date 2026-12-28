// Writing mode's glide (backlog #2140): the page moves to the caret's line on
// the row spring, where it jumped in the frame of each change. Read in every
// painted frame (line-frames.ts). An Enter glides the page a row up over
// several frames, closing on the line's height without passing it, and the
// line rests there in under 400 ms. Going in glides the line from where it
// stood. A key after a scroll by hand far away glides the line in from the
// window's edge. On a page of 1,200 rows, twenty Enters and forty arrows glide
// and rest on the line, and the rows the window measures late move nothing on
// their own (the same faults under reduced motion: writing-mode.spec.ts and
// long-page-line.spec.ts).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { expectGlide, glideOf, lineNow, PAGE, startLineFrames, stopLineFrames, type LineFrame } from './line-frames.js'
import { MODE, PAGE_OF_ROWS, clickEnd, longPage, openLongPage, reach, runAction, twentyEnters, writeFrom } from './typewriter-pages.js'

/** The frames with a line, from the first that stood more than 1 px from its height: how far below it (above is negative), and when. */
function fromAway(frames: LineFrame[]): Array<{ off: number; t: number }> {
  const lined = frames.filter((f) => f.mid !== null).map((f) => ({ off: (f.mid ?? 0) - f.at, t: f.t }))
  const first = lined.findIndex((f) => Math.abs(f.off) > 1)
  return first < 0 ? [] : lined.slice(first)
}

/**
 * The line closed on its height as a spring does: each frame nearer it, never
 * past it, no frame's step more than 0.4 of the distance it started from (the
 * spring's largest is about 0.18 at 60 Hz, twice that with a frame dropped; a
 * jump is all of it), in 5 frames at least, and at rest on it at the end.
 * Returns the frames to rest.
 */
function expectSpring(glide: Array<{ off: number; t: number }>): number {
  const start = Math.abs(glide[0]?.off ?? 0)
  for (let i = 1; i < glide.length; i++) {
    const before = Math.abs(glide[i - 1]?.off ?? 0)
    const now = glide[i]?.off ?? 0
    expect(Math.abs(now)).toBeLessThanOrEqual(before + 0.5)
    expect(now * Math.sign(glide[0]?.off ?? 0)).toBeGreaterThan(-0.75)
    expect(before - Math.abs(now)).toBeLessThanOrEqual(0.4 * start)
  }
  const rest = glide.findIndex((f) => Math.abs(f.off) <= 1)
  expect(rest).toBeGreaterThanOrEqual(5)
  expect(Math.abs(glide[glide.length - 1]?.off ?? Infinity)).toBeLessThanOrEqual(1)
  return rest
}

test('an Enter glides the page a row up over several frames, closing on the line without passing it, and it rests in under 400 ms', async () => {
  const ws = await launchWith(PAGE_OF_ROWS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await writeFrom(page, 'Mooring 4')
    await page.waitForTimeout(500)
    await startLineFrames(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    const frames = await stopLineFrames(page)
    const glide = fromAway(frames)
    // The caret went down a row into the new one, and the page closes on it from there.
    expect(glide[0]?.off).toBeGreaterThan(10)
    const rest = expectSpring(glide)
    expect((glide[rest]?.t ?? Infinity) - (glide[0]?.t ?? 0)).toBeLessThan(400)
    expectGlide(glideOf(frames), 5)
  } finally {
    await ws.close()
  }
})

test('going in glides the caret’s line from where it stood to its height', async () => {
  const ws = await launchWith(PAGE_OF_ROWS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await clickEnd(page, 'Mooring 2')
    const stood = await lineNow(page)
    expect(Math.abs((stood.mid ?? 0) - stood.at)).toBeGreaterThan(50)
    await startLineFrames(page)
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    await page.waitForTimeout(800)
    const frames = await stopLineFrames(page)
    const glide = fromAway(frames)
    // The caret comes back to its row from the palette: its line stands far from its height, and glides there.
    expect(Math.abs(glide[0]?.off ?? 0)).toBeGreaterThan(40)
    expectSpring(glide)
  } finally {
    await ws.close()
  }
})

test('a key after a scroll by hand far away glides the line in from the window’s edge', async () => {
  const ws = await launchWith(PAGE_OF_ROWS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await writeFrom(page, 'Mooring 36')
    const box = await page.locator(PAGE).boundingBox()
    if (box === null) throw new Error('no page')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -3000)
    await expect.poll(async () => (await lineNow(page)).mid ?? 0).toBeGreaterThan(box.y + box.height + 100)
    await page.waitForTimeout(300)
    await startLineFrames(page)
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(800)
    const frames = await stopLineFrames(page)
    const glide = fromAway(frames)
    const height = (frames[0]?.at ?? 0) / 0.45
    // The line starts at the window's foot, a frame's step in at most, never in the window's middle where Chromium brings a caret.
    const starts = glide.findIndex((f) => f.off <= height * 0.55 + 1)
    expect(glide[starts]?.off).toBeGreaterThan(height * 0.55 * 0.6)
    expectSpring(glide.slice(starts))
  } finally {
    await ws.close()
  }
})

test('on a page of 1,200 rows, twenty Enters and forty arrows up glide and rest on the line', async () => {
  test.setTimeout(120_000)
  const ws = await launchWith(longPage(1_200))
  const { page } = ws
  try {
    await openLongPage(ws)
    await reach(page, 'Row 600', 'top')
    await writeFrom(page, 'Row 600')
    expectGlide(await twentyEnters(page), 20)
    await startLineFrames(page)
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowUp', { delay: 30 })
    await page.waitForTimeout(600)
    expectGlide(glideOf(await stopLineFrames(page)), 20)
  } finally {
    await ws.close()
  }
})
