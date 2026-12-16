// A property added under Properties is a property.
//
// Reported 2026-09-24: a property added to the properties outline had
// nothing to do with it, and its bullet changed to a regular one once
// clicked. Reproduced live the same day: the
// row had no definition behind it, drew the "has hidden settings" bullet
// from its position alone, opened into nothing, and was never written to
// the org file. docs/plans/tag-property-creation.md, stage S1.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'
import type { Locator, Page } from 'playwright'
import { rowWithText } from './rows.js'

/** Whether the bullet shows the halo of a collapsed row with hidden content. */
async function bulletHalo(r: Locator): Promise<boolean> {
  return (await r.locator('.outline-item-bullet').first().getAttribute('data-collapsed')) !== null
}

/** The row whose editor has focus: the one the add row just created. */
function focusedRow(page: Page) {
  return page.locator('.outline-item-row:has(.block-editor-input:focus)').first()
}

test.describe('a row added under Properties', () => {
  test('opens onto its settings, and is in the file once named', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      const before = await page.locator('.settings-rows').count()
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)

      // A definition from the moment it exists: its settings are open below
      // the empty row, so the halo it used to draw over nothing is gone.
      await expect(page.locator('.settings-rows')).toHaveCount(before + 1)

      await page.keyboard.type('servings')
      // The Properties section has no hoist title to click away to.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.waitForTimeout(1500)

      const org = workspaceText(ws.dir)
      // A Free field writes no :TYPE: (docs/plans/leaner-files.md).
      expect(org).toMatch(/\*\*\* servings\n:PROPERTIES:\n:ID: [0-9a-f-]+\n(?::CREATED: [^\n]+\n)?(?::UPDATED: [^\n]+\n)?(?::[A-Z_]+: [^\n]*\n)*:END:\n/)
      expect(org).not.toMatch(/\*\*\* servings\n:PROPERTIES:\n[^*]*:TYPE: free\n/)

      // And it is still a property after the index is rebuilt from the file.
      const next = await ws.reopen()
      await gotoSection(next, 'Properties')
      const servings = rowWithText(next, 'servings')
      await expect(servings).toBeVisible()
      expect(await bulletHalo(servings)).toBe(true)
      await servings.locator('.outline-item-bullet').first().click()
      await next.waitForTimeout(400)
      await expect(next.locator('.settings-row-label', { hasText: 'Type' })).toHaveCount(1)
    } finally {
      await ws.close()
    }
  })

  test('a taken name says so and stays in the editor', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)
      await page.keyboard.type('status')
      await page.waitForTimeout(800)
      const r = focusedRow(page)
      await expect(r.locator('.chip--warning')).toHaveText('Another property has this name')
      await page.keyboard.type('2')
      await page.waitForTimeout(800)
      await expect(page.locator('.chip--warning')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  // The answer of 2026-11-13: a row left on a name another one has goes
  // back to the name it had, and its chip goes with it; a tag's row alike.
  for (const { section, made, taken } of [
    { section: 'Properties', made: 'stage', taken: 'status' },
    { section: 'Tags', made: 'label', taken: 'task' },
  ] as const) {
    test(`a ${section === 'Tags' ? "tag's" : "field's"} row left on a taken name goes back to its own`, async () => {
      const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
      const { page } = ws
      try {
        await gotoSection(page, section)
        await page.locator('.outline-item-add-row').first().click()
        await page.waitForTimeout(500)
        await page.keyboard.type(made)
        await page.waitForTimeout(800)
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.waitForTimeout(800)
        // Renamed, by the keys, onto a name another one has.
        await rowWithText(page, made).locator('.block-editor-input').click()
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.type(taken)
        await page.waitForTimeout(800)
        await expect(focusedRow(page).locator('.chip--warning')).toHaveText(section === 'Tags' ? 'Another tag has this name' : 'Another property has this name')
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        if (section === 'Tags') {
          // A tag's taken name asks to join the two (2026-11-18); Cancel keeps them apart.
          const dialog = page.getByRole('alertdialog')
          await expect(dialog).toContainText(`is already a tag`)
          await dialog.getByRole('button', { name: 'Cancel' }).click()
        }
        await page.waitForTimeout(800)
        await expect(rowWithText(page, made)).toBeVisible()
        await expect(page.locator('.chip--warning')).toHaveCount(0)
        await page.waitForTimeout(1500)
        const org = workspaceText(ws.dir)
        expect(org).toMatch(new RegExp(`\\* ${made}\n`))
        // One block of that name: a holder's property heading in its
        // Properties outline (docs/plans/fields-as-rows.md) is none.
        expect(org.match(new RegExp(`\\* ${taken}\n:PROPERTIES:\n:ID: `, 'g')) ?? []).toHaveLength(1)
      } finally {
        await ws.close()
      }
    })
  }
})

// A tag renamed to a name another tag has joins them once asked (the answer
// of 2026-11-18, the rename of #place to "lugar" that went back): the other
// tag's rows take this one, which keeps its block and colour and takes the
// name; one undo splits them again, each tag on its own rows.
const JOIN_STAMP = '[2026-11-01 Sun 09:00]'
const jd = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${JOIN_STAMP}\n${extra}:END:\n`
const PLACE_TAG = 'ad000000-0000-4000-a000-000000000001'
const LUGAR_TAG = 'ad000000-0000-4000-a000-000000000002'
const JOIN_ORG = `* Root
${jd('00000000-0000-0000-0000-000000000001')}** Home
${jd('00000000-0000-0000-0000-000000000008')}*** Casa  :place:
${jd('ad000000-0000-4000-a000-000000000011')}*** Praça  :lugar:
${jd('ad000000-0000-4000-a000-000000000012')}** Tags
${jd('00000000-0000-0000-0000-000000000004')}*** place
${jd(PLACE_TAG, ':COLOR: magenta\n')}*** lugar
${jd(LUGAR_TAG, ':COLOR: red\n')}`

/** Each heading's tags, by its text: `Casa` → `place`. */
function tagsIn(org: string, heading: string): string {
  return new RegExp(`\\* ${heading}\\s+:([^\\n]+):\\n`).exec(org)?.[1] ?? ''
}

for (const where of ['row', 'title'] as const) {
  test(`a tag renamed by its ${where === 'row' ? 'row in Tags' : 'page title'} to a name another tag has joins them once asked, and one undo splits them`, async () => {
    const ws = await launchWith(JOIN_ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      if (where === 'row') {
        await rowWithText(page, 'place').locator('.block-editor-input').click()
      } else {
        await rowWithText(page, 'place').locator('.outline-item-bullet').first().dblclick()
        await expect(page.locator('.hoist-title')).toHaveText('place')
        await page.locator('.hoist-title').click()
      }
      await page.keyboard.press('ControlOrMeta+a')
      // Typed with a pause, as you do: "lu" is saved as the tag's name on
      // the way (your rename of 2026-11-18 made a second #lugar from it).
      await page.keyboard.type('lu')
      await page.waitForTimeout(800)
      await page.keyboard.type('gar')
      await page.waitForTimeout(800)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      const dialog = page.getByRole('alertdialog')
      await expect(dialog).toContainText('is already a tag, on 1 node.')
      await dialog.getByRole('button', { name: 'Join' }).click()
      await expect(dialog).toHaveCount(0)

      // One tag, lugar: #place's block, colour and all, on both rows.
      if (where === 'row') {
        await expect(rowWithText(page, 'place')).toHaveCount(0)
        await expect(page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: /^lugar$/ }) })).toHaveCount(1)
      } else {
        await expect(page.locator('.hoist-title')).toHaveText('lugar')
      }
      await expect.poll(() => tagsIn(workspaceText(ws.dir), 'Casa')).toBe('lugar')
      await expect.poll(() => tagsIn(workspaceText(ws.dir), 'Praça')).toBe('lugar')
      const joined = workspaceText(ws.dir)
      expect(joined).toContain(`* lugar\n:PROPERTIES:\n:ID: ${PLACE_TAG}\n`)
      expect(joined).not.toContain(LUGAR_TAG)
      expect(joined).not.toMatch(/\* place\n/)
      // One tag of the name: the rename typed key by key ("l", "lu", …) made
      // no second one (2026-11-18: the replace found no #place by its name).
      expect(joined.match(/\* lugar\n/g) ?? []).toHaveLength(1)

      // One undo splits them: each tag on its own row again, as it was.
      await page.keyboard.press('ControlOrMeta+z')
      if (where === 'row') {
        await expect(rowWithText(page, 'place')).toBeVisible()
        await expect(rowWithText(page, 'lugar')).toBeVisible()
      } else {
        await expect(page.locator('.hoist-title')).toHaveText('place')
      }
      await expect.poll(() => tagsIn(workspaceText(ws.dir), 'Casa')).toBe('place')
      await expect.poll(() => tagsIn(workspaceText(ws.dir), 'Praça')).toBe('lugar')
      const split = workspaceText(ws.dir)
      expect(split).toContain(`* place\n:PROPERTIES:\n:ID: ${PLACE_TAG}\n`)
      expect(split).toContain(`* lugar\n:PROPERTIES:\n:ID: ${LUGAR_TAG}\n`)
      expect(split.match(/\* lugar\n/g) ?? []).toHaveLength(1)
      expect(split.match(/\* place\n/g) ?? []).toHaveLength(1)
    } finally {
      await ws.close()
    }
  })
}

test.describe('a row typed in Fields', () => {
  test('is a plain row until it binds', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
      if (await crumb.count() > 0) {
        await crumb.click()
        await page.waitForTimeout(500)
      }
      await rowWithText(page, 'task').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      await rowWithText(page, 'Fields').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.type('publisher')
      await page.waitForTimeout(500)

      // Not a definition yet: no halo, nothing to open.
      expect(await bulletHalo(focusedRow(page))).toBe(false)

      await page.locator('.hoist-title').first().click()
      await page.waitForTimeout(1200)
      // Bound: now it is the definition, and it opens onto its settings.
      const bound = rowWithText(page, 'publisher')
      expect(await bulletHalo(bound)).toBe(true)
    } finally {
      await ws.close()
    }
  })
})

test.describe('a property’s name takes no formulas (backlog #1580)', () => {
  test('typing {= in the name stays text, drawn as text, and the file keeps it, its brace guarded', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)
      await page.keyboard.type('size {=1+1}')
      await expect(focusedRow(page).locator('.inline-formula')).toHaveCount(0)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.waitForTimeout(1500)
      expect(workspaceText(ws.dir)).toMatch(/\n\*+ size \{\u200b=1\+1\}\n/u)
      const named = rowWithText(page, 'size {=1+1}')
      await expect(named.locator('.inline-formula')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })
})
