// Every entry of the right-click menu has an icon (backlog #2141), on each
// surface that opens it: one a line, in one column before the labels, which
// line up too, and no two entries of a menu with the same one. Its ink is
// centred on the label within 0.75 px in both themes, read from the pixels
// against the label's first letter, a capital with nothing above or below it.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { FLUENT_ICONS } from '../src/assets/icons/fluent-icons.js'
import { INK_MIDDLE, type LineIcon } from '../src/lib/line-icon.js'
import { drawer } from '../test-support/org-headings.js'
import { centreBelow, inksIn, type Clip } from './ink.js'
import { rowOf } from './rows.js'
import { addClauseButton, openSearchNode } from './search-panel.js'
import { trashBlock } from './trash.js'
import { gotoSection, launchWith } from './workspace.js'

const id = (n: number) => `9c000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const [PLAIN, PILL, LINK, FILE, TASK, GONE, HARBOUR, FERRY, CLIENT, NOTES, LISTS, CODE] = Array.from({ length: 12 }, (_, i) => id(i + 1)) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
]

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a plain row
${drawer(PLAIN)}**** its own row
${drawer(id(20))}*** Ring [[id:${HARBOUR}][Harbour office]] first  :job:
${drawer(PILL)}*** see [[https://example.com/tides][the tides]] first
${drawer(LINK)}*** Map [[file:assets/quay.txt][quay.txt]]
${drawer(FILE)}*** TODO Book the crane
${drawer(TASK)}*** A row to lose
${drawer(GONE)}*** 
${drawer(CODE, ':KIND: code\n')}#+begin_src python
print(1)
#+end_src
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Harbour office
${drawer(HARBOUR)}*** Ferry times  :job:
${drawer(FERRY, ':notes: seven\n:Mood: calm\n')}*** Shelf
${drawer(LISTS, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** job
${drawer(id(30))}**** Fields
${drawer(id(31), ':KIND: fields\n')}***** [[ref:${CLIENT}][client]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** client
${drawer(CLIENT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}*** notes
${drawer(NOTES, ':TYPE: free\n:MULTI: false\n')}`

const THEMES = ['light', 'dark'] as const
const menuOf = (page: Page) => page.locator('.block-context-menu')

/** Opens the menu on `at`, and waits until it has grown open from the pointer (D29). */
async function openOn(page: Page, at: Locator): Promise<void> {
  await at.click({ button: 'right' })
  const menu = menuOf(page)
  await expect(menu).toBeVisible()
  await menu.evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.timeline instanceof DocumentTimeline)
        .map((a) => a.finished),
    ),
  )
}

async function shut(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(menuOf(page)).toHaveCount(0)
}

interface Entry {
  label: string
  icons: number
  /** The drawing, to tell one icon from another. */
  drawing: string
  /** The icon's box and the label's first letter's. */
  icon: Clip
  letter: Clip
  /** Where the icon and the label start, from the entry's own left edge. */
  iconAt: number
  labelAt: number
  /** The label's text runs past the entry, or onto a second line. */
  cut: boolean
}

/** The menu's entries as drawn. */
const entriesOf = (page: Page): Promise<Entry[]> =>
  menuOf(page)
    .locator('.block-context-menu-item')
    .evaluateAll((items) =>
      items.map((item) => {
        const box = (r: DOMRect) => ({ x: r.x, y: r.y, width: r.width, height: r.height })
        const own = item.getBoundingClientRect()
        const icons = [...item.querySelectorAll(':scope > .block-context-menu-icon > svg.icon')]
        const label = item.querySelector('.block-context-menu-label')
        const text = label === null ? null : document.createTreeWalker(label, NodeFilter.SHOW_TEXT).nextNode()
        if (label === null || text === null) throw new Error('an entry with no label')
        const first = document.createRange()
        first.setStart(text, 0)
        first.setEnd(text, 1)
        const all = document.createRange()
        all.selectNodeContents(label)
        const icon = icons[0]?.getBoundingClientRect() ?? new DOMRect()
        return {
          label: label.textContent,
          icons: icons.length,
          drawing: icons[0]?.innerHTML ?? '',
          icon: box(icon),
          letter: box(first.getBoundingClientRect()),
          iconAt: icon.x - own.x,
          labelAt: first.getBoundingClientRect().x - own.x,
          cut: all.getBoundingClientRect().right > own.right || all.getBoundingClientRect().height > 1.6 * first.getBoundingClientRect().height,
        }
      }),
    )

/** An entry the menu lists once for each property or tag, with the one icon. */
const LISTED = /^(Set as|Add to) /

/** One icon an entry, in one column, the labels in another, and none drawn twice; the labels, for what the surface offers. */
async function expectIcons(page: Page, surface: string): Promise<string[]> {
  const entries = await entriesOf(page)
  const labels = entries.map((e) => e.label)
  expect(entries.length, surface).toBeGreaterThan(0)
  expect(
    entries.filter((e) => e.icons !== 1).map((e) => e.label),
    `${surface}: entries without one icon`,
  ).toEqual([])
  const first = present(entries[0])
  const apart = (at: 'iconAt' | 'labelAt') => entries.filter((e) => Math.abs(e[at] - first[at]) > 0.1).map((e) => e.label)
  expect(apart('iconAt'), `${surface}: icons out of the column`).toEqual([])
  expect(apart('labelAt'), `${surface}: labels out of the column`).toEqual([])
  const once = entries.filter((e) => !LISTED.test(e.label))
  const twice = once.filter((e) => once.some((o) => o !== e && o.drawing === e.drawing)).map((e) => e.label)
  expect(twice, `${surface}: entries with the same icon`).toEqual([])
  return labels
}

/** The whole menu inside the window, no label cut. */
async function expectFits(page: Page, surface: string): Promise<void> {
  const box = present(await menuOf(page).boundingBox())
  const view = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
  expect(box.x, surface).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width, surface).toBeLessThanOrEqual(view.width)
  expect(box.y + box.height, surface).toBeLessThanOrEqual(view.height)
  expect(
    (await entriesOf(page)).filter((e) => e.cut).map((e) => e.label),
    `${surface}: labels cut`,
  ).toEqual([])
}

const around = (b: Clip, pad: number): Clip => ({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })

/** Each icon's ink centred on its label's, in both themes, from one screenshot a theme. */
async function expectCentred(page: Page, surface: string): Promise<void> {
  const box = present(await menuOf(page).boundingBox())
  // A menu taller than its room scrolls: what stands past its end, or under its fade, is measured in another's.
  const scrolls = await menuOf(page)
    .locator('.overlay-scroll')
    .evaluate((el) => el.scrollHeight > el.clientHeight)
  const end = box.y + box.height - (scrolls ? 40 : 0)
  const entries = (await entriesOf(page)).filter((e) => e.icon.y + e.icon.height < end)
  for (const theme of THEMES) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t)
    }, theme)
    await page.waitForTimeout(200)
    const inks = await inksIn(
      page,
      box,
      entries.flatMap((e) => [around(e.icon, 1), e.letter]),
    )
    const off = entries.map((e, i) => ({ label: e.label, off: centreBelow(present(inks[2 * i]), present(inks[2 * i + 1])) }))
    const worst = off.reduce((a, b) => (Math.abs(b.off) > Math.abs(a.off) ? b : a))
    console.log(`[ink] ${surface} ${theme}: worst ${worst.off.toFixed(2)} at ${worst.label}`)
    expect(
      off.filter((e) => Math.abs(e.off) > 0.75),
      `${surface}, ${theme}`,
    ).toEqual([])
  }
}

async function windowAt(ws: Awaited<ReturnType<typeof launchWith>>, width: number, height: number) {
  await ws.app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height)
    },
    { width, height },
  )
  await ws.page.waitForTimeout(400)
}

const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')

test('each entry of a row’s, a link’s, a title’s and a selection’s menu has its icon, centred on the label', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openOn(page, rowOf(page, PLAIN).locator('.block-editor-input'))
    expect(await expectIcons(page, 'row')).toEqual(expect.arrayContaining(['Add tag', 'Move to…', 'Unwrap', 'History', 'Delete block']))
    await expectCentred(page, 'row')
    await shut(page)
    // The smaller and the larger text size take the icon with them (Settings › Appearance).
    for (const [size, scale] of [
      ['smaller', '14 / 15'],
      ['larger', '17 / 15'],
    ] as const) {
      await page.evaluate((v) => {
        document.documentElement.style.setProperty('--type-scale', `calc(${v})`)
      }, scale)
      await openOn(page, rowOf(page, PLAIN).locator('.block-editor-input'))
      await expectCentred(page, `row, ${size} text`)
      await shut(page)
    }
    await page.evaluate(() => {
      document.documentElement.style.removeProperty('--type-scale')
    })

    await openOn(page, rowOf(page, LINK).locator('.web-link'))
    expect(await expectIcons(page, 'web link')).toEqual(expect.arrayContaining(['Open link', 'Copy address', 'Keep page…', 'Edit link…', 'Remove link']))
    await expectCentred(page, 'web link')
    await shut(page)

    for (const row of [PLAIN, GONE, TASK])
      await rowOf(page, row)
        .locator('.block-editor-input')
        .click({ modifiers: ['ControlOrMeta'] })
    await openOn(page, rowOf(page, TASK))
    expect(await expectIcons(page, 'selection')).toEqual(expect.arrayContaining(['Add tag to 3 blocks', 'Move 3 blocks to…', 'Delete 3 blocks']))
    await expectCentred(page, 'selection')
    await shut(page)
    await page.keyboard.press('Escape')

    await rowOf(page, PLAIN).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('a plain row')
    await openOn(page, page.locator('.hoist-title'))
    await expectIcons(page, 'page title')
    await expectCentred(page, 'page title')
  } finally {
    await ws.close()
  }
})

test('every other surface’s menu draws an icon for each entry, its own entries included', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const on = async (surface: string, at: Locator, has: string[]) => {
      await openOn(page, at)
      expect(await expectIcons(page, surface)).toEqual(expect.arrayContaining(has))
      await shut(page)
    }
    await gotoSection(page, 'Notebook')
    await on('section title', page.locator('.section-title'), ['History'])
    await on('node pill', rowOf(page, PILL).locator('.inline-link'), ['Edit label', 'Remove link', 'Set as client'])
    await on('file chip', rowOf(page, FILE).locator('.file-chip'), ['Rename file…'])
    await on('task', rowOf(page, TASK), ['Remove checkbox'])
    await on('code block', rowOf(page, CODE), ['Turn into text', 'Language…'])
    await on('add row', page.locator('.outline-item-add-row').last(), ['Attach file…'])

    // Pinned, a node's row in the sidebar.
    await openOn(page, rowOf(page, TASK))
    await menuOf(page).getByRole('button', { name: 'Pin to sidebar' }).click()
    await on('sidebar pin', page.locator('.sidebar-pin .outline-item-row').first(), ['Unpin from sidebar'])

    // The side pane's title.
    await openOn(page, rowOf(page, PLAIN))
    await menuOf(page)
      .getByRole('button', { name: /^Open to the side/ })
      .click()
    await expect(page.locator('.side-pane .hoist-title')).toHaveText('a plain row')
    await on('side pane', page.locator('.side-pane .hoist-title'), ['Open in main view'])

    await gotoSection(page, 'Calendar')
    await on('day title', main(page).locator('.section-title'), ['View…', 'Pin to sidebar'])

    // A search node: its own row, a result, and a node of its setup.
    await openSearchNode(page, 'Library', 'Shelf')
    await on('search node', rowOf(page, LISTS), ['Turn into plain block'])
    await addClauseButton(page, '+ Node').click()
    const value = page.locator('.search-clause-row').last().locator('.search-clause-nodes')
    await value.locator('.outline-item-add-row').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Harbour')
    await expect(page.locator('.picker-item .suggestion-row-title').first()).toHaveText('Harbour office')
    await page.keyboard.press('Enter')
    await expect(value.locator('.clone-pill')).toHaveText('Harbour office')
    await on('search setup', value.locator('.outline-item-row').first(), ['Remove from search'])

    // A node's properties: a defined one's name, a plain key's, a value.
    await rowOf(page, FERRY).locator('.outline-item-bullet').first().dblclick()
    const key = page.locator('.property-table-key').filter({ hasText: 'notes' }).first()
    await on('property', key.locator('.outline-item-row').first(), ['Remove from this block', 'Add to job properties'])
    await on('plain key', page.locator('.property-table-key-adhoc', { hasText: 'Mood' }), [
      'Turn into property',
      'Remove from this block',
      'Add to job properties',
    ])
    await on('property value', page.locator('.property-table-values .outline-item-row').first(), ['History'])

    await gotoSection(page, 'Notebook')
    await trashBlock(page, GONE)
    await gotoSection(page, 'Trash')
    await on('trash', page.locator('.trash-entry .block-editor-input').first(), ['Restore', 'Delete for good…'])
  } finally {
    await ws.close()
  }
})

test('the menu fits a narrow window at its edge, with its longest labels', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Just wide enough for two columns, then for one.
    for (const width of [580, 520]) {
      await windowAt(ws, width, 760)
      for (const row of [PLAIN, GONE, TASK])
        await rowOf(page, row)
          .locator('.block-editor-input')
          .click({ modifiers: ['ControlOrMeta'] })
      const box = present(await rowOf(page, TASK).boundingBox())
      await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2, { button: 'right' })
      await expect(menuOf(page)).toBeVisible()
      await page.waitForTimeout(400)
      expect(await expectIcons(page, `selection at ${width}`)).toContain('Put 3 blocks under a new row')
      await expectFits(page, `selection at ${width}`)
      await shut(page)
      await page.keyboard.press('Escape')
      await openOn(page, rowOf(page, PLAIN))
      await expectIcons(page, `row at ${width}`)
      await expectFits(page, `row at ${width}`)
      await shut(page)
    }
  } finally {
    await ws.close()
  }
})

test('the drawings a menu moves stand off their box’s middle by what it moves them', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const listed = Object.entries(INK_MIDDLE) as Array<[LineIcon, number]>
    const drawn = await ws.page.evaluate(
      (icons) =>
        icons.map((paths) => {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
          const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
          for (const d of paths) {
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
            path.setAttribute('d', d)
            group.append(path)
          }
          svg.append(group)
          document.body.append(svg)
          const ink = group.getBBox()
          svg.remove()
          return ink.y + ink.height / 2
        }),
      listed.map(([name]) => [...(FLUENT_ICONS[name][16] as { regular: readonly string[] }).regular]),
    )
    for (const [i, [name, middle]] of listed.entries()) expect(Math.abs(present(drawn[i]) - middle), name).toBeLessThan(0.1)
  } finally {
    await ws.close()
  }
})
