// Task blocks (O8, docs/plans/o8-task-blocks.md): a checkbox on a row, kept
// as Org's TODO / DONE keyword, and a count of finished tasks on the parent.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const { drawer } = madeAt(STAMP)
const DUNE = 'tb000000-0000-4000-a000-000000000001'

const TRIP = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plan the trip
**** Book flights
**** Book hotel
*** Dune
${drawer(DUNE)}*** TODO Finish [[id:${DUNE}][Dune]]
*** Ideas
`

// The outline's shape, with every row's property drawer taken out (docs/plans/row-ids-and-times.md).
const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))

const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const box = (page: Page, title: string) => rowWithText(page, title).locator(':scope > .task-checkbox')

async function openTrip(page: Page) {
  await gotoSection(page, 'Notebook')
  await rowWithText(page, 'Plan the trip').locator('.outline-item-toggle').first().click()
  await page.waitForTimeout(400)
}

test('Cmd+Enter adds a box, ticks it, and takes it off; the parent counts it; the file keeps it', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await openTrip(page)
    await text(page, 'Book flights').click()
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveAttribute('aria-checked', 'false')
    await expect(rowWithText(page, 'Plan the trip').locator('.block-title-cell').first()).toHaveAttribute('data-task-count', '0/1')

    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveAttribute('aria-checked', 'true')
    await expect(rowWithText(page, 'Book flights')).toHaveClass(/is-task-done/)
    await expect(rowWithText(page, 'Plan the trip').locator('.block-title-cell').first()).toHaveAttribute('data-task-count', '1/1')
    // Ticked, it carries when it was done (O8b).
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\*\* DONE Book flights\nCLOSED: \[[^\]]+\]\n\*\*\*\* Book hotel\n/)

    // The caret stayed in the row: a third Cmd+Enter takes the box off.
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveCount(0)
    await expect(rowWithText(page, 'Plan the trip').locator('.block-title-cell').first()).not.toHaveAttribute('data-task-count')
    await expect.poll(() => org(ws.dir)).toContain('**** Book flights\n**** Book hotel\n')
  } finally {
    await ws.close()
  }
})

test('a click ticks the box, undo unticks it, and a restart keeps what is left', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await box(page, 'Finish Dune').click()
    await expect(box(page, 'Finish Dune')).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => org(ws.dir)).toContain(`*** DONE Finish [[id:${DUNE}][Dune]]`)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(box(page, 'Finish Dune')).toHaveAttribute('aria-checked', 'false')
    await box(page, 'Finish Dune').click()
    await page.waitForTimeout(1500)

    const next = await ws.reopen()
    await gotoSection(next, 'Notebook')
    await expect(box(next, 'Finish Dune')).toHaveAttribute('aria-checked', 'true')
  } finally {
    await ws.close()
  }
})

test('an open task carries no strike line, so a selection and the tag wave show none', async () => {
  // The open task once carried its line in transparent ink, and a text
  // selection (which draws the decorations it covers in the text's colour)
  // and the tag wave (whose clip takes the line's shape) both showed it.
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const decoration = (title: string) =>
      text(page, title).evaluate((el) => {
        const cs = getComputedStyle(el)
        return { line: cs.textDecorationLine, color: cs.textDecorationColor }
      })
    expect(await decoration('Finish Dune')).toEqual({ line: 'none', color: 'rgba(0, 0, 0, 0)' })
    await box(page, 'Finish Dune').click()
    await expect(rowWithText(page, 'Finish Dune')).toHaveClass(/is-task-done/)
    await expect.poll(() => decoration('Finish Dune').then((d) => d.line)).toBe('line-through')
    await expect.poll(() => decoration('Finish Dune').then((d) => d.color)).not.toBe('rgba(0, 0, 0, 0)')
  } finally {
    await ws.close()
  }
})

test('the done count in front of a hoisted title is set in the interface face, like a row count', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await openTrip(page)
    await text(page, 'Book flights').click()
    await page.keyboard.press('ControlOrMeta+Enter')
    const face = (selector: string) =>
      page.locator(selector).first().evaluate((el) => getComputedStyle(el, '::after').fontFamily)
    await expect(rowWithText(page, 'Plan the trip').locator('.block-title-cell').first()).toHaveAttribute('data-task-count', '0/1')
    const row = await face('.block-title-cell[data-task-count]')
    await rowWithText(page, 'Plan the trip').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Plan the trip')
    await expect(page.locator('.hoist-title')).toHaveAttribute('data-task-count', '0/1')
    expect(await face('.hoist-title')).toBe(row)
  } finally {
    await ws.close()
  }
})

test('the same task shows its box in a references panel', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Dune').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Dune')
    const section = page.locator('.references-section')
    await expect(section).toContainText('Finish')
    await expect(section.locator('.task-checkbox')).toHaveCount(1)
    await expect(section.locator('.task-checkbox')).toHaveAttribute('aria-checked', 'false')
  } finally {
    await ws.close()
  }
})

test('the menu adds and removes the box', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Ideas').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Add checkbox' }).click()
    await expect(box(page, 'Ideas')).toHaveCount(1)
    await rowWithText(page, 'Ideas').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Remove checkbox' }).click()
    await expect(box(page, 'Ideas')).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toContain('*** Ideas\n')
  } finally {
    await ws.close()
  }
})

test('"[] " or "TODO " typed first on a row makes it a task', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await openTrip(page)
    await text(page, 'Book hotel').click()
    await page.keyboard.press(lineEndKey)
    // The new row takes the caret a moment after Enter.
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await page.keyboard.type('[] pack')
    await expect(box(page, 'pack')).toHaveAttribute('aria-checked', 'false')
    await expect(rowWithText(page, 'Plan the trip').locator('.block-title-cell').first()).toHaveAttribute('data-task-count', '0/1')

    // On a plain row, "TODO " does the same.
    await text(page, 'Ideas').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await page.keyboard.type('TODO call mom')
    await expect(box(page, 'call mom')).toHaveAttribute('aria-checked', 'false')
    await page.locator('.section-title').click()
    await expect.poll(() => org(ws.dir)).toContain('**** TODO pack\n')
    await expect.poll(() => org(ws.dir)).toContain('*** Ideas\n*** TODO call mom\n')
  } finally {
    await ws.close()
  }
})

test('Enter on a task makes another task, and Enter on an empty one does what it does on an empty row', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Finish Dune').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await page.keyboard.type('Read Hyperion')
    await expect(box(page, 'Read Hyperion')).toHaveAttribute('aria-checked', 'false')

    // At the page's top level an empty task rings, and keeps its box
    // (user 2026-11-14, revising O8's rule of 2026-09-26).
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const fresh = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input:focus') })
    await expect(fresh.locator(':scope > .task-checkbox')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(fresh).toHaveAttribute('data-bell', '')
    await page.waitForTimeout(300)
    await expect(fresh.locator(':scope > .task-checkbox')).toHaveCount(1)
    await page.keyboard.type('Read Ilium')
    await page.locator('.section-title').click()
    await expect.poll(() => org(ws.dir)).toContain('*** TODO Read Hyperion\n*** TODO Read Ilium\n*** Ideas\n')
  } finally {
    await ws.close()
  }
})

test('Enter on an empty task outdents it with its box, and Backspace takes the box off before the row', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await openTrip(page)
    await text(page, 'Book hotel').click()
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book hotel')).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    const fresh = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input:focus') })
    await expect(fresh.locator(':scope > .task-checkbox')).toHaveCount(1)

    // Enter outdents the empty task out of Plan the trip, its box with it.
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await page.keyboard.type('Pack')
    await page.locator('.section-title').click()
    await expect.poll(() => org(ws.dir)).toContain('**** TODO Book hotel\n*** TODO Pack\n*** Dune\n')

    // Backspace on an empty task: the box first, then the row.
    await text(page, 'Pack').click()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
    await page.waitForTimeout(300)
    const empty = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input:focus') })
    await expect(empty.locator(':scope > .task-checkbox')).toHaveCount(1)
    await page.keyboard.press('Backspace')
    await expect(empty.locator(':scope > .task-checkbox')).toHaveCount(0)
    await page.waitForTimeout(300)
    await expect(page.locator('.block-editor-input:focus')).toHaveCount(1)
    await page.keyboard.press('Backspace')
    await expect.poll(() => org(ws.dir)).toContain('**** TODO Book hotel\n*** Dune\n')
  } finally {
    await ws.close()
  }
})

/**
 * Every frame painted over `ms`, from after the keys `press` sends: the
 * caret's centre less the focused text's left edge, and that edge. Read
 * after layout, as the frame paints (a 1px mark toggled each frame, its
 * resize observed).
 */
async function caretFrames(page: Page, ms: number, press: () => Promise<void>) {
  const frames = page.evaluate((ms) => new Promise<Array<{ off: number | null; left: number }>>((resolve) => {
    const out: Array<{ off: number | null; left: number }> = []
    const dot = document.createElement('div')
    dot.style.cssText = 'position:fixed;left:0;top:0;height:1px;width:1px;pointer-events:none'
    document.body.appendChild(dot)
    const t0 = performance.now()
    const ro = new ResizeObserver(() => {
      const c = document.querySelector<HTMLElement>('.drawn-caret')
      const cr = c && getComputedStyle(c).display !== 'none' ? c.getBoundingClientRect() : null
      const left = (document.activeElement as HTMLElement).getBoundingClientRect().left
      out.push({ off: cr ? cr.left + cr.width / 2 - left : null, left })
    })
    ro.observe(dot)
    const tick = () => {
      dot.style.width = dot.style.width === '2px' ? '1px' : '2px'
      if (performance.now() - t0 < ms) requestAnimationFrame(tick)
      else { ro.disconnect(); dot.remove(); resolve(out) }
    }
    requestAnimationFrame(tick)
  }), ms)
  await page.waitForTimeout(50)
  await press()
  return frames
}

// A tagged row's text runs inline with its chips, and an empty one keeps
// its size as its box goes or comes: its caret stood where the text had
// been, on the chip, until a key moved it (a recording, 2026-11-15).
test('an empty tagged task’s caret moves with its text in the frame its box goes or comes', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row above
*** TODO   :bug:
${drawer('tb000000-0000-4000-a000-0000000000b1')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const tagged = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-tag', { hasText: 'bug' }) }).first()
    const cell = present(await tagged.locator('.block-title-cell').boundingBox())
    await page.mouse.click(cell.x + cell.width - 6, cell.y + cell.height / 2)
    await expect(tagged.locator('.block-editor-input')).toBeFocused()
    await expect(page.locator('.drawn-caret:not([data-off])')).toBeVisible()
    await page.waitForTimeout(300)

    for (const [label, key, boxes] of [['the box goes', 'Backspace', 0], ['the box comes', 'ControlOrMeta+Enter', 1]] as const) {
      const frames = await caretFrames(page, 300, () => page.keyboard.press(key))
      await expect(tagged.locator(':scope > .task-checkbox')).toHaveCount(boxes)
      // The text moved, and every frame drew the caret at its edge.
      expect(new Set(frames.map((f) => Math.round(f.left))).size, `${label}: the text moved`).toBeGreaterThan(1)
      const off = frames.filter((f) => f.off === null || Math.abs(f.off) > 1)
      expect(off, `${label}: frames with the caret off the text's edge`).toEqual([])
    }
  } finally {
    await ws.close()
  }
})

test('Cmd+Enter on a selection ticks every box, then takes them off', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await openTrip(page)
    await text(page, 'Book flights').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Book hotel').click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveAttribute('aria-checked', 'false')
    await expect(box(page, 'Book hotel')).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveAttribute('aria-checked', 'true')
    await expect(box(page, 'Book hotel')).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(box(page, 'Book flights')).toHaveCount(0)
    await expect(box(page, 'Book hotel')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('"[] " typed first in a hoisted title makes the block a task', async () => {
  const ws = await launchWith(TRIP)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Ideas').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Ideas')
    await page.locator('.hoist-title').click()
    // To the start of the title.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.type('[] ')
    await expect(page.locator('.hoist-title-morph > .task-checkbox')).toHaveAttribute('aria-checked', 'false')
    await expect(page.locator('.hoist-title')).toHaveText('Ideas')
    await expect.poll(() => org(ws.dir)).toContain('*** TODO Ideas\n')
  } finally {
    await ws.close()
  }
})
