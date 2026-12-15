// The segmented control (docs/design-system.md, `<SegmentedControl>`,
// revised 2026-10-24): it stands as tall as a dropdown, and its selection
// mark slides to the option picked on the row spring, put there at once
// under reduced motion. Settings › Appearance's Page width is the control
// here (its Font until that went, 2026-11-23): a pick leaves the pane, and
// so the options, where they are.

import { expect, test, type Page } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { present } from '@aleph/shared'

/** The mark's left edge in each frame from now until `pick` has settled. */
async function slide(page: Page, pick: string): Promise<number[]> {
  await page.evaluate(() => {
    const w = window as unknown as { marks: number[]; sampling: boolean }
    w.marks = []
    w.sampling = true
    const tick = () => {
      const mark = document.querySelector('[aria-label="Page width"] .segmented-mark')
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
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    const width = page.getByRole('radiogroup', { name: 'Page width' })
    await expect(width).toBeVisible()
    // Its own height: the pane scales in as it opens, which a box measured
    // then would count.
    expect(await width.evaluate((el) => getComputedStyle(el).height)).toBe('28px')

    // Its frames pass between the two options: it travels.
    const wide = page.getByRole('radio', { name: 'Wide' })
    const sliding = await slide(page, 'Wide')
    const start = present(sliding[0])
    const end = present(sliding.at(-1))
    expect(end).toBeCloseTo(present(await wide.boundingBox()).x, 0)
    expect(sliding.filter((x) => x > start + 1 && x < end - 1).length).toBeGreaterThan(2)

    // Reduced motion: from one option to the other with nothing between.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const jumping = await slide(page, 'Full')
    const from = present(jumping[0])
    const to = present(jumping.at(-1))
    expect(to).toBeGreaterThan(from)
    expect(jumping.filter((x) => x > from + 1 && x < to - 1)).toEqual([])
  } finally {
    await ws.close()
  }
})
