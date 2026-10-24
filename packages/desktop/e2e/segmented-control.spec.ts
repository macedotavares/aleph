// The segmented control (docs/design-system.md, `<SegmentedControl>`,
// revised 2026-10-24): it stands as tall as a dropdown, and its selection
// mark slides to the option picked on the row spring, put there at once
// under reduced motion. Settings › Appearance's Font is the control here:
// its labels are the chrome's, which a pick leaves at their size.

import { expect, test, type Page } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

/** The mark's left edge in each frame from now until `pick` has settled. */
async function slide(page: Page, pick: string): Promise<number[]> {
  await page.evaluate(() => {
    const w = window as unknown as { marks: number[]; sampling: boolean }
    w.marks = []
    w.sampling = true
    const tick = () => {
      const mark = document.querySelector('[aria-label="Font"] .segmented-mark')
      w.marks.push(Math.round((mark?.getBoundingClientRect().left ?? 0) * 10) / 10)
      if (w.sampling) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.getByRole('radio', { name: pick }).click()
  await page.waitForTimeout(700)
  return page.evaluate(() => {
    const w = window as unknown as { marks: number[]; sampling: boolean }
    w.sampling = false
    return w.marks
  })
}

test('a segmented control stands as tall as a dropdown, and its mark slides to a pick, at once under reduced motion', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await page.keyboard.press('Meta+,')
    const font = page.getByRole('radiogroup', { name: 'Font' })
    await expect(font).toBeVisible()
    // Its own height: the pane scales in as it opens, which a box measured
    // then would count.
    expect(await font.evaluate((el) => getComputedStyle(el).height)).toBe('28px')

    // Its frames pass between the two options: it travels.
    const serif = page.getByRole('radio', { name: 'Serif' })
    const sliding = await slide(page, 'Serif')
    const start = sliding[0]!
    const end = sliding.at(-1)!
    expect(end).toBeCloseTo((await serif.boundingBox())!.x, 0)
    expect(sliding.filter((x) => x > start + 1 && x < end - 1).length).toBeGreaterThan(2)

    // Reduced motion: from one option to the other with nothing between.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const jumping = await slide(page, 'Mono')
    const from = jumping[0]!
    const to = jumping.at(-1)!
    expect(to).toBeGreaterThan(from)
    expect(jumping.filter((x) => x > from + 1 && x < to - 1)).toEqual([])
  } finally {
    await ws.close()
  }
})
