// The row's menu reads by theme (your ask, 2026-10-09: too many entries,
// group them and add separators): the pill under the pointer; what the
// block holds; what it is; where it sits; where to see it; the surface's
// own entries; Delete. A divider follows each group that has an entry.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const DUNE = 'mg000000-0000-4000-a000-000000000001'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a plain row
*** Read [[id:${DUNE}][Dune]] next
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Dune
${drawer(DUNE)}`

/** The groups, in order; an entry the row doesn't offer is left out. */
const GROUPS: string[][] = [
  ['Edit label'],
  ['Add tag', 'Add note', 'Edit note', 'Add checkbox', 'Remove checkbox', 'Attach file…', 'Other names…'],
  ['Turn into search node', 'Turn into plain block', 'Turn into code block', 'Turn into text', 'Language…'],
  ['Move to…', 'Duplicate'],
  ['View…', 'Open in new tab', 'Open to the side', 'Open in main view', 'Pin to sidebar', 'Unpin from sidebar', 'Show in graph', 'Connect…', 'History', 'Copy link'],
]

/** The menu as drawn: labels, with '—' for each divider. */
const drawn = (page: Page) =>
  page.locator('.block-context-menu > .overlay-scroll > *').evaluateAll((els) =>
    els.map((el) =>
      el.classList.contains('block-context-menu-divider')
        ? '—'
        : (el.querySelector('.block-context-menu-label')?.textContent ?? el.textContent ?? '').trim(),
    ),
  )

function expected(present: string[]): string[] {
  const out: string[] = []
  for (const group of GROUPS) {
    const here = group.filter((label) => present.includes(label))
    if (here.length === 0) continue
    out.push(...here, '—')
  }
  out.push('Delete block')
  return out
}

test('the row menu groups its entries by theme, a divider after each group', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: 'a plain row' }).first()
    await row.click({ button: 'right' })
    // It opens once the graph's membership is read, a frame or two on.
    await expect(page.locator('.block-context-menu')).toBeVisible()
    const menu = await drawn(page)
    const labels = menu.filter((m) => m !== '—')
    // Every entry offered belongs to a group, and the groups come in order.
    expect(menu).toEqual(expected(labels))
    expect(labels).toEqual(expect.arrayContaining(['Add tag', 'Move to…', 'History', 'Delete block']))
    await page.keyboard.press('Escape')

    // On a pill: its own entries lead, then the block's.
    await page.locator(`.block-editor-input .inline-link[data-link-id="${DUNE}"]`).first().click({ button: 'right' })
    await expect(page.locator('.block-context-menu')).toBeVisible()
    const onPill = await drawn(page)
    expect(onPill.slice(0, 2)).toEqual(['Edit label', '—'])
    expect(onPill).toEqual(expected(onPill.filter((m) => m !== '—')))
  } finally {
    await ws.close()
  }
})
