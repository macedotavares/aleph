// A value whose block lives somewhere else rests as a pill, and a pill takes
// its keys from `PillWidget`. That widget used to be wired straight to the
// tree's handlers, which all return early on a row with no placement — so on
// a value, Backspace, Cmd+Backspace, Enter and typing beside the pill did
// nothing, and the context menu was the only way to correct a value picked
// from Options.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { CLONE_ROW, gotoSection, launchWith, VALUE_PILLS, type Workspace, workspaceText } from './workspace.js'
import { propertyTexts } from '../test-support/org-text.js'

async function openDraft(page: Page) {
  await gotoSection(page, 'Library')
  await page.waitForTimeout(500)
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await page.waitForTimeout(600)
}

function fieldOf(page: Page, key: string) {
  return page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: new RegExp(`^${key}$`) }) })
    .first()
}

function valuesOf(page: Page, key: string) {
  // By value id: the field's + row is an `.outline-item-row` too.
  return fieldOf(page, key).locator('.property-field-values .outline-item-row[data-property-value-id]')
}

/** Put focus on a value's pill, parked on the caret slot to its right. */
async function caretRightOf(page: Page, key: string, index: number) {
  await valuesOf(page, key).nth(index).locator('.clone-pill').click()
  await page.keyboard.press('ArrowRight')
  await expect(valuesOf(page, key).nth(index).locator('.pill-widget')).toHaveAttribute('data-slot', 'caretRight')
}

/** What has focus: an editor's text, or a pill widget and its slot. */
function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el) return null
    return {
      pill: el.hasAttribute('data-pill-widget'),
      slot: el.dataset.slot ?? null,
      text: el.textContent ?? '',
    }
  })
}

function orgFile(ws: Workspace) {
  return workspaceText(ws.dir)
}

async function withDraft(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(VALUE_PILLS)
  try {
    await openDraft(ws.page)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

test.describe('removing a pill value', () => {
  test('Backspace selects the pill, the second Backspace removes the value', async () => {
    await withDraft(async (page, ws) => {
      await expect(valuesOf(page, 'stage')).toHaveCount(1)
      await caretRightOf(page, 'stage', 0)
      await page.keyboard.press('Backspace')
      await expect(valuesOf(page, 'stage').first().locator('.pill-widget')).toHaveAttribute('data-slot', 'selected')
      await page.keyboard.press('Backspace')
      await expect(valuesOf(page, 'stage')).toHaveCount(0)
      // The single-value field falls back to its + row.
      await expect(fieldOf(page, 'stage').locator('.outline-item-add-row')).toBeVisible()
      // The value went; the option it pointed at did not.
      await expect.poll(() => propertyTexts(orgFile(ws), 'stage')).toEqual([])
      expect(orgFile(ws)).toMatch(/\*+ Todo\n/)
    })
  })

  test('Cmd+Backspace removes it from a caret slot in one press', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'stage', 0)
      await page.keyboard.press('ControlOrMeta+Backspace')
      await expect(valuesOf(page, 'stage')).toHaveCount(0)
    })
  })

  test('undo brings the value back', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'stage', 0)
      await page.keyboard.press('ControlOrMeta+Backspace')
      await expect(valuesOf(page, 'stage')).toHaveCount(0)
      await page.keyboard.press('ControlOrMeta+z')
      await expect(valuesOf(page, 'stage')).toHaveCount(1)
      await expect(valuesOf(page, 'stage').first()).toContainText('Todo')
    })
  })

  test('the caret moves to the value before it', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'status', 1)
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await expect(valuesOf(page, 'status')).toHaveCount(2)
      await expect.poll(() => focused(page)).toMatchObject({ pill: false, text: 'first' })
      // Caret at the end of it: typing appends.
      await page.keyboard.type('!')
      await expect(valuesOf(page, 'status').first()).toContainText('first!')
    })
  })
})

test.describe('a field left empty', () => {
  /** Remove `stage`'s only value from the keyboard. */
  async function emptyStage(page: Page) {
    await valuesOf(page, 'stage').first().locator('.clone-pill').click()
    await page.keyboard.press('Backspace')
    await expect(valuesOf(page, 'stage')).toHaveCount(0)
  }
  const addRowOf = (page: Page) => fieldOf(page, 'stage').locator('.outline-item-add-row')

  test('hands the caret to its + row, and Backspace there leaves the property', async () => {
    await withDraft(async (page) => {
      await emptyStage(page)
      await expect(addRowOf(page)).toBeFocused()
      await expect(page.locator('.outline-item-add-row:focus ~ .drawn-caret')).toBeVisible()
      // Drawn over the row's slot, where its text would start: centred on
      // it, and as tall as its line.
      const offSlot = await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const slot = inPage(document.querySelector('.outline-item-add-row:focus [data-caret-slot]')).getBoundingClientRect()
        const caret = inPage(document.querySelector('.drawn-caret')).getBoundingClientRect()
        const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
        return Math.max(Math.abs(centre(caret).x - centre(slot).x), Math.abs(centre(caret).y - centre(slot).y))
      })
      expect(offSlot).toBeLessThanOrEqual(1)
      // The row above is the key pill, where Backspace would take the
      // property off the block. Here it does nothing.
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(400)
      await expect(fieldOf(page, 'stage')).toHaveCount(1)
      await expect(addRowOf(page)).toBeFocused()
    })
  })

  test('typing on the + row starts the value, and the Options filter on it', async () => {
    await withDraft(async (page) => {
      await emptyStage(page)
      await page.keyboard.type('do', { delay: 40 })
      const cell = valuesOf(page, 'stage').first().locator('.block-editor-input')
      await expect(cell).toHaveText('do')
      // The options by the search rule (S5): a word typed starts a word of
      // the option, so "do" finds Doing, and neither Todo nor Backlog.
      const popup = page.locator('.mention-autocomplete').first()
      await expect(popup).toContainText('Doing')
      await expect(popup).not.toContainText('Todo')
      await expect(popup).not.toContainText('Backlog')
    })
  })

  test('Enter on the + row adds an empty value with the caret in it', async () => {
    await withDraft(async (page) => {
      await emptyStage(page)
      await page.keyboard.press('Enter')
      await expect(valuesOf(page, 'stage')).toHaveCount(1)
      await page.waitForTimeout(300)
      await page.keyboard.type('x')
      await expect(valuesOf(page, 'stage').first().locator('.block-editor-input')).toHaveText('x')
    })
  })

  test('ArrowUp leaves the + row for the row above', async () => {
    await withDraft(async (page) => {
      await emptyStage(page)
      await page.keyboard.press('ArrowUp')
      await expect.poll(() => focused(page)).toMatchObject({ pill: true, text: 'stage' })
    })
  })

  test('the + row spans the cell', async () => {
    await withDraft(async (page) => {
      await emptyStage(page)
      const row = await addRowOf(page).boundingBox()
      const cell = await fieldOf(page, 'stage').locator('.property-field-values').boundingBox()
      expect(row && cell && Math.abs(row.width - cell.width)).toBeLessThanOrEqual(1)
    })
  })
})

test.describe('the removed-field tray', () => {
  test('is a flow row whose chips line up with the table', async () => {
    await withDraft(async (page) => {
      await page.locator('.property-table-key .clone-pill', { hasText: /^status$/ }).click()
      await page.keyboard.press('Backspace')
      const chip = page.locator('.property-tray .dashed-add-button', { hasText: 'Status' })
      await expect(chip).toBeVisible()
      const chipBox = await chip.boundingBox()
      const tableBox = await page.locator('.property-table').first().boundingBox()
      expect(chipBox && tableBox && Math.abs(chipBox.x - tableBox.x)).toBeLessThanOrEqual(1)
      // The table keeps the 8px it has from the label when there is no tray.
      expect(chipBox && tableBox && Math.round(tableBox.y - (chipBox.y + chipBox.height))).toBe(8)
      const paint = await page.locator('.property-tray').evaluate((el) => {
        const cs = getComputedStyle(el)
        return { shadow: cs.boxShadow, border: cs.borderTopStyle }
      })
      expect(paint).toEqual({ shadow: 'none', border: 'none' })
    })
  })
})

test.describe('removing a text value', () => {
  test('Cmd+Shift+Backspace hands the caret to the pill before it', async () => {
    await withDraft(async (page) => {
      await valuesOf(page, 'status').nth(2).locator('.block-editor-input').click()
      await page.keyboard.press('ControlOrMeta+Shift+Backspace')
      await expect(valuesOf(page, 'status')).toHaveCount(2)
      await expect.poll(() => focused(page)).toMatchObject({ pill: true, slot: 'caretRight' })
    })
  })

  test('removing the first value hands the caret to the next one', async () => {
    await withDraft(async (page) => {
      await valuesOf(page, 'status').nth(0).locator('.block-editor-input').click()
      await page.keyboard.press('ControlOrMeta+Shift+Backspace')
      await expect(valuesOf(page, 'status')).toHaveCount(2)
      await expect.poll(() => focused(page)).toMatchObject({ pill: true, slot: 'caretLeft' })
    })
  })
})

test.describe('other keys beside a pill value', () => {
  test('Enter on a multi property adds a value after it', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'status', 1)
      await page.keyboard.press('Enter')
      await expect(valuesOf(page, 'status')).toHaveCount(4)
      await page.waitForTimeout(300)
      await page.keyboard.type('added')
      await expect(valuesOf(page, 'status').nth(2)).toContainText('added')
    })
  })

  // At machine speed and at a typist's. The second key used to land while
  // the first was still being reified: on the old pill, which reified again,
  // or nowhere at all.
  for (const delay of [0, 80]) {
    test(`typing keeps the pill and adds the text beside it (${delay}ms between keys)`, async () => {
      await withDraft(async (page, ws) => {
        await caretRightOf(page, 'status', 1)
        await page.keyboard.type('zzz', { delay })
        const row = valuesOf(page, 'status').nth(1)
        await expect(row.locator('.block-editor-input')).toHaveText('Anchor target zzz')
        await expect(row.locator('.block-editor-input .inline-link')).toHaveText('Anchor target')
        await expect(valuesOf(page, 'status')).toHaveCount(3)
        await page.locator('.hoist-title, .section-title').first().click()
        // The text and the pill are the value's own content: its node's
        // heading in the holder's Properties outline, the field's second
        // value (docs/plans/fields-as-rows.md).
        await expect.poll(() => propertyTexts(orgFile(ws), 'status').some(t => /^\[\[id:[^\]]+\]\[Anchor target\]\] zzz$/u.test(t))).toBe(true)
        // Written once, there: no wrapper heading in the Library. The shared
        // block keeps its text.
        expect(orgFile(ws).match(/^\*+ \[\[id:[^\]]+\]\[Anchor target\]\] zzz\n/gmu)).toHaveLength(1)
        expect(orgFile(ws)).toMatch(/^\*+ Anchor target$/m)
      })
    })
  }

  // O5: the org file used to carry only the flattened label, so a restart
  // brought the value back as plain text.
  test('a restart keeps the pill and the text beside it, still editable', async () => {
    await withDraft(async (page, ws) => {
      await caretRightOf(page, 'status', 1)
      await page.keyboard.type('zzz', { delay: 40 })
      await page.locator('.hoist-title, .section-title').first().click()
      await expect.poll(() => orgFile(ws)).toMatch(/\]\[Anchor target\]\] zzz$/m)

      const reopened = await ws.reopen()
      await openDraft(reopened)
      const row = valuesOf(reopened, 'status').nth(1)
      await expect(row.locator('.block-editor-input')).toHaveText('Anchor target zzz')
      await expect(row.locator('.block-editor-input .inline-link')).toHaveText('Anchor target')
      await expect(row.locator('.pill-widget')).toHaveCount(0)
      await expect(valuesOf(reopened, 'status')).toHaveCount(3)

      await row.locator('.block-editor-input').click()
      await reopened.keyboard.press('End')
      await reopened.keyboard.type('y')
      await expect(row.locator('.block-editor-input')).toHaveText('Anchor target zzzy')
    })
  })

  test('undo takes the typed text back to the pill', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'status', 1)
      await page.keyboard.type('z')
      await expect(valuesOf(page, 'status').nth(1).locator('.block-editor-input')).toHaveText('Anchor target z')
      await page.locator('.hoist-title, .section-title').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.press('ControlOrMeta+z')
      await expect(valuesOf(page, 'status').nth(1).locator('.pill-widget')).toHaveText('Anchor target')
    })
  })

  test('Cmd+Shift+Down reorders the field', async () => {
    await withDraft(async (page) => {
      await caretRightOf(page, 'status', 1)
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      const rows = valuesOf(page, 'status')
      await expect(rows.nth(1)).toContainText('last')
      await expect(rows.nth(2)).toContainText('Anchor target')
      await expect.poll(() => focused(page)).toMatchObject({ pill: true, text: 'Anchor target' })
    })
  })
})

test.describe('a clone pill in the tree', () => {
  async function withClone(fn: (page: Page) => Promise<void>) {
    const ws = await launchWith(CLONE_ROW)
    try {
      await gotoSection(ws.page, 'Notebook')
      await ws.page.waitForTimeout(500)
      await fn(ws.page)
    } finally {
      await ws.close()
    }
  }

  // `António` is placed twice: at the top of Home and under the collapsed
  // `mais coisas`, so the one row on screen is the top-level pill.
  test('Cmd+Backspace from a caret slot detaches the placement', async () => {
    await withClone(async (page) => {
      const pill = page.locator('.pill-widget')
      await expect(pill).toHaveCount(1)
      await pill.locator('.clone-pill').click()
      await page.keyboard.press('ArrowRight')
      await expect(pill).toHaveAttribute('data-slot', 'caretRight')
      await page.keyboard.press('ControlOrMeta+Backspace')
      await expect(pill).toHaveCount(0)
      await expect(page.locator('.outline-item-row', { hasText: /^António$/ })).toHaveCount(0)
    })
  })

  test('Cmd+Shift+Down moves it below its sibling', async () => {
    await withClone(async (page) => {
      // A clone row's text carries its reference count after the name.
      const order = async () => {
        const texts = await page.locator('.outline-item-row').allInnerTexts()
        return {
          antonio: texts.findIndex(t => t.startsWith('António')),
          mais: texts.findIndex(t => t.startsWith('mais coisas')),
        }
      }
      const before = await order()
      expect(before.antonio).toBeGreaterThanOrEqual(0)
      expect(before.antonio).toBeLessThan(before.mais)
      await page.locator('.pill-widget .clone-pill').click()
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      await expect.poll(async () => {
        const after = await order()
        return after.antonio > after.mais
      }).toBe(true)
      await expect.poll(() => focused(page)).toMatchObject({ pill: true, text: 'António' })
    })
  })
})
