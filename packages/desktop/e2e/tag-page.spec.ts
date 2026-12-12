// A tag has ONE page.
//
// Reported 2026-09-23 with two screenshots: clicking a tag pill opened a
// bespoke `TagView` (its own "Properties" panel, "Default content" and
// "Tagged blocks"), while hoisting the same tag from the Tags outline showed
// the real `Fields` container and the references panel. Same tag, two pages,
// nothing keeping them in step.
//
// `TagView` is gone (702 lines) and both routes now hoist the tag block, so
// there is nowhere for them to diverge. This test is what says so.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'
import { rowWithText } from './rows.js'

async function expand(page: Page, text: string) {
  await rowWithText(page, text).locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(400)
}

/**
 * The Tags anchor itself, not whatever was last hoisted inside it.
 *
 * The sidebar remembers a section's last view, so clicking `Tags` after
 * visiting a tag reopens that tag. The breadcrumb is the way back to the
 * root — and its presence is itself the proof that a tag page is an
 * ordinary hoisted block.
 */
async function gotoTagsRoot(page: Page) {
  await gotoSection(page, 'Tags')
  const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
  if (await crumb.count() > 0) {
    await crumb.click()
    await page.waitForTimeout(500)
  }
}

/** What the tag page shows, as a comparable shape. */
async function pageShape(page: Page) {
  return {
    title: (await page.locator('.hoist-title').innerText()).trim(),
    rows: await page.locator('.outline-item-row .block-editor-input, .outline-item-row .clone-pill')
      .allInnerTexts(),
    sections: await page.locator('.references-subsection .disclosure-toggle-label, .references-heading')
      .allInnerTexts(),
  }
}

test.describe('one tag, one page', () => {
  test('clicking a tag and hoisting it land on the same thing', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      // ---- route A: click the tag pill on a tagged block ---------------
      await gotoSection(page, 'Library')
      await page.locator('.block-tag', { hasText: 'task' }).first().click()
      await page.waitForTimeout(700)
      const viaPill = await pageShape(page)

      // ---- route B: Tags, then hoist the tag ---------------------------
      await gotoTagsRoot(page)
      await rowWithText(page, 'task').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      const viaHoist = await pageShape(page)

      expect(viaPill.title).toBe('task')
      expect(viaHoist).toEqual(viaPill)
    } finally {
      await ws.close()
    }
  })

  test('the tag page lists what carries the tag', async () => {
    // `TagView`'s "Tagged blocks" was the one thing the outliner lacked, and
    // therefore the only reason the two pages could not be one. It is a
    // references subsection now.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await rowWithText(page, 'task').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      // References, by its heading: Related, under it, is a listing too.
      const references = page.locator('.references-section', { has: page.locator('.references-heading') })
      await expect(references).toContainText('Tagged with this')
      await expect(references).toContainText('Write the thing')
    } finally {
      await ws.close()
    }
  })

  test('a binding carries its required word, and nothing else on the right', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await expand(page, 'task')
      await expand(page, 'Fields')
      const binding = rowWithText(page, 'status')
      await expect(binding.locator('.binding-required-word')).toHaveText('optional')
      await binding.locator('.binding-required-word').click()
      await page.waitForTimeout(500)
      await expect(binding.locator('.binding-required-word')).toHaveText('required')
      // The chips it replaced are gone from the app entirely.
      await expect(page.locator('.property-decoration-chip')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('typing a row in Fields creates and binds a field', async () => {
    // No draft row, no "+ Add property" button: the outline operation is the
    // schema operation.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await expand(page, 'task')
      // Hoist into `Fields` and use the outliner's own add row — the same
      // gesture that adds a block anywhere else in the app.
      await rowWithText(page, 'Fields').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.type('publisher')
      await page.locator('.hoist-title').first().click()
      await page.waitForTimeout(1200)

      await expect(rowWithText(page, 'publisher')).toBeVisible()
      // …and it is a real definition under the Properties anchor.
      await gotoSection(page, 'Properties')
      await expect(rowWithText(page, 'publisher')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

test.describe('a tag is a block wherever it appears', () => {
  test('"Used by tags" lists tag blocks, not hand-drawn rows', async () => {
    // `UsedByTagsSubsection` drew its own bullet-and-label row on the
    // premise that "tags are not blocks". They are: they live under the
    // Tags anchor, they hold `Fields` and `Template`, and hoisting one is
    // how you open it. The premise was stale, so the renderer went.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await rowWithText(page, 'status').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(800)

      const section = page.locator('.references-section', { has: page.locator('.references-heading') })
      await expect(section).toContainText('Used by tags')
      // Scoped to THIS subsection, which is where the tag's `Fields`
      // placement of `status` is listed.
      const subsection = section
        .locator('.references-subsection')
        .filter({ hasText: 'Used by tags' })
        .first()
      // A real entry row, the same primitive every other subsection uses.
      const entry = subsection.locator('.references-entry').first()
      await expect(entry).toContainText('task')
      await expect(entry.locator('.outline-item-bullet')).toHaveCount(1)

      // And it navigates to the tag's page, which is the tag block.
      await entry.locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(800)
      await expect(page.locator('.hoist-title')).toHaveText('task')
      await expect(rowWithText(page, 'Fields')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

test.describe('a property placed in a tag\'s Fields', () => {
  test('is listed under Used by tags and left out of Cloned in', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await rowWithText(page, 'status').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(800)

      const section = page.locator('.references-section', { has: page.locator('.references-heading') })
      const used = section.locator('.references-subsection').filter({ hasText: 'Used by tags' }).first()
      await expect(used.locator('.references-entry').first()).toContainText('task')
      // The tag's Fields container is the property's only place besides its
      // own home, so no Cloned in entry names the tag.
      const cloned = section.locator('.references-subsection').filter({ hasText: 'Cloned in' })
      await expect(cloned.locator('.references-entry').filter({ hasText: 'Fields' })).toHaveCount(0)
      await expect(cloned.locator('.references-entry').filter({ hasText: 'task' })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })
})

test.describe('a property opened from a tag', () => {
  test('lists no Properties anchor in Cloned in', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await expand(page, 'task')
      await expand(page, 'Fields')
      await rowWithText(page, 'status').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(800)
      await expect(page.locator('.hoist-title')).toContainText('status')

      const section = page.locator('.references-section', { has: page.locator('.references-heading') })
      const cloned = section.locator('.references-subsection').filter({ hasText: 'Cloned in' })
      // The Properties anchor is every property's home, so it never shows.
      await expect(cloned.locator('.references-entry')).toHaveCount(0)
      await expect(cloned.filter({ hasText: 'Properties' })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })
})

test.describe('parity case B — a property value is a block', () => {
  test('a value cell offers the same menu a block row offers', async () => {
    // Set by the user on 2026-09-22 as an acceptance test:
    //   "I should be able to create search nodes as values in property
    //    fields, just like i can in a regular outline."
    //
    // `PropertyValueOutlineItem` used to hand `BlockContextMenu` three of
    // its seven entries — the same component, a subset, chosen by the
    // calling surface rather than by the block.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      // The properties panel hangs below the row, so the row has to be open.
      await expand(page, 'Write the thing')
      const value = page.locator('.property-table-values .outline-item-row').first()
      await expect(value).toBeVisible()
      await value.click({ button: 'right' })
      await page.waitForTimeout(400)

      const menu = page.locator('.block-context-menu')
      await expect(menu).toBeVisible()
      await expect(menu).toContainText('Turn into search node')
      await expect(menu).toContainText('Show in graph')
    } finally {
      await ws.close()
    }
  })
})

test.describe('a container keeps its kind', () => {
  test('Fields and a definition offer no "Turn into search node"', async () => {
    // One click on it used to overwrite the container's kind, and with it
    // the tag's whole schema. docs/plans/tag-property-creation.md, S2.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await expand(page, 'task')
      await rowWithText(page, 'Fields').click({ button: 'right' })
      await page.waitForTimeout(400)
      const menu = page.locator('.block-context-menu')
      await expect(menu).toBeVisible()
      await expect(menu).not.toContainText('Turn into search node')
      await page.keyboard.press('Escape')

      await gotoSection(page, 'Properties')
      await rowWithText(page, 'notes').click({ button: 'right' })
      await page.waitForTimeout(400)
      await expect(page.locator('.block-context-menu')).toBeVisible()
      await expect(page.locator('.block-context-menu')).not.toContainText('Turn into search node')
    } finally {
      await ws.close()
    }
  })
})
