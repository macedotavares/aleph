// The same block, rendered anywhere, offers the same affordances.
//
// This is CLAUDE.md §10 and the `everything-is-a-node` rule, as a test that
// runs. It exists because the rule kept being broken in a way no unit test
// could see, and the user kept finding it in screenshots:
//
//   2026-09-22  `TagsSection` drew the Tags page from tag NAMES with
//               `hasHiddenContent={false}` hardcoded, so a tag could never
//               show its `Fields` container however good the data was.
//   2026-09-23  the hoisted-block title in `Outliner.tsx` painted trailing
//               chips but had no `below`, so a hoisted property definition
//               showed none of the settings rows it shows everywhere else.
//
// Both are the same failure: a surface that renders a block without going
// through the row primitive. A unit test on `getBlockRole` or `Decoration`
// passes happily while the screen is wrong, because the bug is that the
// surface never asked. So this drives the packaged app.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

/**
 * Every definition settings row label on screen, in order. A tag's own
 * Colour row (`settings-rows--tag`) is left out: expanding a tag to reach
 * its Fields shows it too (docs/plans/tag-colours.md).
 */
async function settingsLabels(page: Page): Promise<string[]> {
  return page.locator('.settings-rows:not(.settings-rows--tag) .settings-row-label').allInnerTexts()
}

/**
 * The outline row reading exactly `text`.
 *
 * Matches the editor AND the clone pill: a definition bound to a tag has two
 * placements, so it renders as a pill under the Properties anchor and as an
 * editor where it has only one. Same block, two presentations — which is the
 * thing this file is here to keep honest.
 */
function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({
      has: page.locator(
        '.block-editor-input, .clone-pill',
        { hasText: new RegExp(`^${text}$`) },
      ),
    })
    .first()
}

/**
 * Expand a collapsed row by clicking its bullet.
 *
 * The wait is load-bearing: the bullet holds a single click for 250ms to see
 * whether a second one arrives (double-click hoists), so the toggle fires
 * after the timer, never on mouseup.
 */
async function expand(page: Page, text: string) {
  await row(page, text).locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(400)
}

// `status` is a Free field, so its other side's two rows show between Multi
// and Values: every Free field can name its node in a value
// (docs/plans/one-field-type-for-writing.md, section 1 and decision 9).
const EXPECTED = ['Type', 'Multi', 'Listed on the value as', 'A task is part of its status', 'Values', 'Suggest saved', 'Fill from the parent', 'Default']

test.describe('a property definition shows the same settings everywhere', () => {
  test('under the Properties anchor, hoisted, and inside a tag', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      // ---- 1. the Properties page -------------------------------------
      await gotoSection(page, 'Properties')
      await expect(row(page, 'status')).toBeVisible()
      // Collapsed by default: a list of fields reads as a list of names.
      expect(await settingsLabels(page)).toEqual([])
      await expand(page, 'status')
      expect(await settingsLabels(page)).toEqual(EXPECTED)

      // ---- 2. hoisted into the definition ------------------------------
      // This is the surface that was broken: the title is drawn by
      // `Outliner`, not by `OutlineItem`.
      await row(page, 'status').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(500)
      await expect(page.locator('.hoist-title')).toHaveText('status')
      expect(await settingsLabels(page)).toEqual(EXPECTED)

      // ---- 3. in a tagged block's properties pane ----------------------
      // The pane already renders the definition's `Options` container, so it
      // is already showing the block's subtree. Showing every child EXCEPT
      // the synthesised settings is the arbitrary half of a rule.
      await gotoSection(page, 'Library')
      await expand(page, 'Write the thing')
      const keyCell = page
        .locator('.property-table-key .outline-item-row')
        .filter({ has: page.locator('.clone-pill', { hasText: /^status$/ }) })
        .first()
      await expect(keyCell).toBeVisible()
      await keyCell.locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      expect(await settingsLabels(page)).toEqual(EXPECTED)

      // ---- 4. inside the tag's Fields container ------------------------
      await gotoSection(page, 'Tags')
      await expand(page, 'task')
      await expect(row(page, 'Fields')).toBeVisible()
      await expand(page, 'Fields')
      await expect(row(page, 'status')).toBeVisible()
      await expand(page, 'status')
      expect(await settingsLabels(page)).toEqual(EXPECTED)
    } finally {
      await ws.close()
    }
  })

  test('shows only the settings its type can use', async () => {
    // `boolean` already defines its two values, so Values and Suggest saved
    // do not bind — and the row must agree with the capability table
    // wherever it is rendered. Default binds for every type a value can
    // hold (FD4): Yes or No here.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await expand(page, 'notes')
      expect(await settingsLabels(page)).toEqual(['Type', 'Multi', 'Fill from the parent', 'Default'])

      await row(page, 'notes').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(500)
      expect(await settingsLabels(page)).toEqual(['Type', 'Multi', 'Fill from the parent', 'Default'])
    } finally {
      await ws.close()
    }
  })
})

test.describe('a tag page is an outline', () => {
  test('a tag shows its Fields container and the bindings inside it', async () => {
    // `TagsSection` listed tag NAMES and hardcoded `hasHiddenContent={false}`,
    // so this was structurally impossible until the Tags anchor started
    // rendering through the outliner like Library and Properties.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      await expect(row(page, 'task')).toBeVisible()
      await expand(page, 'task')
      await expect(row(page, 'Fields')).toBeVisible()
      await expand(page, 'Fields')
      await expect(row(page, 'status')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

test.describe('a definition keeps its identity away from the Properties anchor', () => {
  test('in a references listing, it still shows its settings', async () => {
    // Found by an audit on 2026-09-24. Role was POSITIONAL — "your placement's
    // parent is the Properties anchor, or a Fields container" — so a
    // definition surfacing anywhere else came out `regular` and lost its
    // settings rows, while still rendering its real children. Seven surfaces
    // had that shape. Identity is a fact about the block now.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      // The tag's own page lists what carries it, through the same
      // `ListedBlockEntry` every references subsection uses.
      await gotoSection(page, 'Properties')
      await expect(row(page, 'status')).toBeVisible()
      await row(page, 'status').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)

      // `status` is bound to #task, so its own page lists the tag under
      // "Used by tags" — a definition rendered by a listing entry.
      // References, by its heading: Related, under it, is a listing too.
      const section = page.locator('.references-section', { has: page.locator('.references-heading') })
      await expect(section).toContainText('Used by tags')

      // And the definition rendered in the properties pane of a tagged block
      // keeps its settings, which is the same claim from the other side.
      await gotoSection(page, 'Library')
      await expand(page, 'Write the thing')
      const keyCell = page
        .locator('.property-table-key .outline-item-row')
        .filter({ has: page.locator('.clone-pill', { hasText: /^status$/ }) })
        .first()
      await keyCell.locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      expect(await settingsLabels(page)).toEqual(EXPECTED)
    } finally {
      await ws.close()
    }
  })
})
