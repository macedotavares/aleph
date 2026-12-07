// Every structural edit lands in one commit (docs/plans/u3a-one-commit-edits.md).
//
// A structural edit writes, then refetches every list it touched. Left to
// refetch one by one, the lists landed in separate commits, and the outline
// painted states that never existed: a merge's text twice, a split's tail in
// neither row, a moved row in two places or in none.
//
// Each case records the outline on every animation frame from just before
// the key until well after it, and every frame has to read as the outline
// before the edit or after it, in that order. Undo is checked the same way.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-29 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ANTONIO = 'a1000000-0000-4000-a000-0000000000c1'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Bravo one
**** b1
**** b2
*** Charlie
*** Delta four
*** Echo
`

const HOME = ['Alpha', 'Bravo one', '  b1', '  b2', 'Charlie', 'Delta four', 'Echo']

// ---- what the screen shows, frame by frame -------------------------------

/**
 * Runs in the page: the open outline as indented lines, a pill as `[label]`.
 * A row hidden on purpose (a merge's leaving row) is not on screen.
 */
function readOutline(): string[] {
  const text = (editor: Element): string => {
    let out = ''
    for (const node of editor.childNodes) {
      if (node instanceof HTMLElement && node.classList.contains('inline-link')) out += `[${node.textContent ?? ''}]`
      else out += node.textContent ?? ''
    }
    return out.replace(/\u200B/g, '')
  }
  const lines: string[] = []
  for (const row of document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id]')) {
    if (row.closest('.property-table')) continue
    if (getComputedStyle(row).visibility === 'hidden') continue
    let depth = 0
    for (let el = row.parentElement; el; el = el.parentElement) {
      if (el.classList.contains('outline-item-children')) depth++
    }
    const editor = row.querySelector('.block-editor-input, .pill-widget')
    lines.push('  '.repeat(depth) + (editor ? text(editor) : ''))
  }
  return lines
}

const screen = (page: Page) => page.evaluate(readOutline)
const expectScreen = (page: Page, lines: string[]) =>
  expect.poll(() => screen(page), { timeout: 5000 }).toEqual(lines)

/**
 * The outline on every frame while `gesture` runs, from a frame before it
 * until `ms` after it started. Distinct states only, in order.
 */
async function statesDuring(page: Page, gesture: () => Promise<void>, ms = 700): Promise<string[][]> {
  await page.evaluate(`window.__readOutline = ${readOutline.toString()}`)
  const recording = page.evaluate(
    (ms) =>
      new Promise<string[][]>((resolve) => {
        const read = (window as unknown as { __readOutline: () => string[] }).__readOutline
        const states: string[][] = []
        const start = performance.now()
        const tick = () => {
          const now = read()
          if (JSON.stringify(now) !== JSON.stringify(states.at(-1))) states.push(now)
          if (performance.now() - start < ms) requestAnimationFrame(tick)
          else resolve(states)
        }
        requestAnimationFrame(tick)
      }),
    ms,
  )
  await page.waitForTimeout(50)
  await gesture()
  return recording
}

/** Every frame reads as `before` or `after`, and the last one as `after`. */
function expectOneCommit(states: string[][], before: string[], after: string[]) {
  const named = states.map((s) =>
    JSON.stringify(s) === JSON.stringify(before) ? 'before' : JSON.stringify(s) === JSON.stringify(after) ? 'after' : s,
  )
  expect(named, 'every frame reads as before or after').toEqual(
    named[0] === 'before' ? ['before', 'after'] : ['after'],
  )
}

// ---- gestures -------------------------------------------------------------

const exactly = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\u200B?$`)

const rowOf = (page: Page, text: string) =>
  page
    .locator('.outline-item-row[data-placement-id]')
    .filter({ has: page.locator('.block-editor-input, .pill-widget', { hasText: exactly(text) }) })
    .first()

const editorOf = (page: Page, text: string) => rowOf(page, text).locator('.block-editor-input').first()

/** Focus the row reading `text`, with the caret `offset` characters in (`'end'` for the end). */
async function caretIn(page: Page, text: string, offset: number | 'end') {
  await editorOf(page, text).click()
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    if (offset === 'end') {
      range.selectNodeContents(el)
      range.collapse(false)
    } else {
      let left = offset
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node: Node | null = walker.nextNode()
      while (node && left > (node.textContent ?? '').length) {
        left -= (node.textContent ?? '').length
        node = walker.nextNode()
      }
      if (node) range.setStart(node, left)
      else range.selectNodeContents(el)
      range.collapse(true)
    }
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }, offset)
}

const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

/** Home, with Bravo one open: a section's rows start collapsed. */
async function withHome(fn: (page: Page, ws: Workspace) => Promise<void>, source = SOURCE, open = 'Bravo one') {
  const ws = await launchWith(source)
  try {
    await gotoSection(ws.page, 'Notebook')
    await editorOf(ws.page, open).click()
    await ws.page.keyboard.press('ControlOrMeta+ArrowDown')
    await ws.page.waitForTimeout(300)
    await blur(ws.page)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** The gesture, then its undo, each in one commit. */
async function oneCommitEachWay(page: Page, gesture: () => Promise<void>, after: string[], before = HOME) {
  expectOneCommit(await statesDuring(page, gesture), before, after)
  await expectScreen(page, after)
  await page.waitForTimeout(300)
  expectOneCommit(await statesDuring(page, () => page.keyboard.press('ControlOrMeta+z')), after, before)
  await expectScreen(page, before)
}

async function dragBullet(page: Page, from: string, to: { y: number }, dwell = 150) {
  const bullet = await rowOf(page, from).locator('.outline-item-bullet').first().boundingBox()
  if (!bullet) throw new Error(`no bullet for ${from}`)
  const x = bullet.x + bullet.width / 2
  await page.mouse.move(x, bullet.y + bullet.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, to.y, { steps: 10 })
  await page.waitForTimeout(dwell)
}

// ---- text: split and merge -----------------------------------------------

test.describe('split and merge', () => {
  test('a split moves its tail to the new row in one frame', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Delta four', 3)
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', 'Charlie', 'Del', 'ta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Enter'), after)
    })
  })

  test('text typed right after Enter goes to the new row', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Delta four', 3)
      await page.keyboard.press('Enter')
      await page.keyboard.type('xyz')
      await expectScreen(page, ['Alpha', 'Bravo one', '  b1', '  b2', 'Charlie', 'Del', 'xyzta four', 'Echo'])
      await blur(page)
      await page.waitForTimeout(1500)
      const org = withoutPropertyDrawers(workspaceText(ws.dir))
      expect(org).toContain('*** Del\n*** xyzta four\n*** Echo')
    })
  })

  test('a merge back shows its text once', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Delta four', 0)
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', 'CharlieDelta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Backspace'), after)
    })
  })

  test('a merge forward shows its text once', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Charlie', 'end')
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', 'CharlieDelta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Delete'), after)
    })
  })

  test('a merge that takes children moves them in the same frame', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Bravo one', 0)
      // Alpha takes the text and the two children, and opens to show them.
      const after = ['AlphaBravo one', '  b1', '  b2', 'Charlie', 'Delta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Backspace'), after)
    })
  })

  test('a refused merge shakes the row', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Alpha', 0)
      await page.keyboard.press('Backspace')
      await expect(rowOf(page, 'Alpha')).toHaveAttribute('data-bell', '')
      await expectScreen(page, HOME)
    })
  })
})

// ---- moves ----------------------------------------------------------------

test.describe('moves', () => {
  test('Tab under an open row (the regression guard)', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Charlie', 'end')
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', '  Charlie', 'Delta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Tab'), after)
    })
  })

  test('Tab under a row with no children yet', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Echo', 'end')
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', 'Charlie', 'Delta four', '  Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Tab'), after)
    })
  })

  test('Shift+Tab', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'b2', 'end')
      const after = ['Alpha', 'Bravo one', '  b1', 'b2', 'Charlie', 'Delta four', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Shift+Tab'), after)
    })
  })

  test("a selection's move", async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Charlie', 'end')
      await page.keyboard.press('Shift+ArrowDown')
      await page.keyboard.press('Shift+ArrowDown')
      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      const after = ['Alpha', 'Charlie', 'Delta four', 'Bravo one', '  b1', '  b2', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('ControlOrMeta+Shift+ArrowUp'), after)
    })
  })

  test("a selection's delete", async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Charlie', 'end')
      await page.keyboard.press('Shift+ArrowDown')
      await page.keyboard.press('Shift+ArrowDown')
      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      const after = ['Alpha', 'Bravo one', '  b1', '  b2', 'Echo']
      await oneCommitEachWay(page, () => page.keyboard.press('Backspace'), after)
    })
  })

  test('Move to… on one row', async () => {
    await withHome(async (page) => {
      await rowOf(page, 'Echo').click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
      await expect(page.locator('.picker-search')).toBeFocused()
      await page.keyboard.type('b1')
      await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['b1'])
      const states = await statesDuring(page, () => page.keyboard.press('Enter'))
      // b1 shows its new child or stays closed; either way, one commit.
      const after = present(states.at(-1))
      expect(after).not.toContain('Echo')
      expectOneCommit(states, HOME, after)
    })
  })

  test('a drag of one row', async () => {
    await withHome(async (page) => {
      const alpha = await rowOf(page, 'Alpha').boundingBox()
      if (!alpha) throw new Error('rows not laid out')
      await dragBullet(page, 'Echo', { y: alpha.y + 3 })
      const after = ['Echo', 'Alpha', 'Bravo one', '  b1', '  b2', 'Charlie', 'Delta four']
      await oneCommitEachWay(page, () => page.mouse.up(), after)
    })
  })

  test('a drag of two rows undoes in one step', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Charlie', 'end')
      await page.keyboard.press('Shift+ArrowDown')
      await page.keyboard.press('Shift+ArrowDown')
      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      const alpha = await rowOf(page, 'Alpha').boundingBox()
      if (!alpha) throw new Error('rows not laid out')
      await dragBullet(page, 'Charlie', { y: alpha.y + 3 })
      const after = ['Charlie', 'Delta four', 'Alpha', 'Bravo one', '  b1', '  b2', 'Echo']
      await oneCommitEachWay(page, () => page.mouse.up(), after)
    })
  })
})

// ---- a drop under a clone -------------------------------------------------

const CLONES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** António
${drawer(ANTONIO)}**** detalhe
*** mais coisas
**** [[id:${ANTONIO}][António]]
*** coisas
`

test('a row dropped into a clone stays in that place', async () => {
  await withHome(async (page, ws) => {
    await expectScreen(page, ['António', 'mais coisas', '  António', 'coisas'])
    const clone = await page.locator('.outline-item-children .outline-item-row[data-placement-id]').first().boundingBox()
    if (!clone) throw new Error('clone row not laid out')
    // Into the middle of the collapsed clone, held until it arms.
    await dragBullet(page, 'coisas', { y: clone.y + clone.height / 2 }, 900)
    await page.mouse.up()
    await page.waitForTimeout(1500)
    const org = () => withoutPropertyDrawers(workspaceText(ws.dir))
    // The clone became a local wrapper holding the row; the node took no child.
    expect(org()).toMatch(/\*\*\* mais coisas\n\*\*\*\* \[\[id:[^\]]+\]\[António\]\]\n\*\*\*\*\* coisas\n/)
    expect(org()).toMatch(/\*\*\* António\n\*\*\*\* detalhe\n\*\* /)
    // One undo takes the drop and the wrapper back, and the place comes
    // back as it was, the node's own (`id:`). It came back as a reference
    // (`ref:`) until 2026-09-30 (TASKS.md, Outliner).
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org()).toMatch(/\*\*\* mais coisas\n\*\*\*\* \[\[id:[^\]]+\]\[António\]\]\n\*\*\* coisas\n/)
  }, CLONES, 'mais coisas')
})
