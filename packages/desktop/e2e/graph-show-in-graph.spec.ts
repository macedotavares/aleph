// "Show in graph" puts the node in the middle of the view, zoomed in until
// its label shows, and selects it as a click does, so its connections light
// up (TASKS.md, Graph, 2026-10-05). It framed the node with its neighbours,
// off centre, with a focus ring that went after four seconds. The layout may
// still be moving when the graph opens, so the camera follows the node until
// it settles.

import { expect, test } from '@playwright/test'
import { graphNode, waitForGraph } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `gs000000-0000-4000-a000-${String(n).padStart(12, '0')}`
let rows = ''
for (let n = 1; n <= 30; n++) {
  rows += `*** Node ${n} [[id:${id(((n * 7) % 30) + 1)}][Node ${((n * 7) % 30) + 1}]] and [[id:${id(((n * 11) % 30) + 1)}][x]]\n${drawer(id(n))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

test('"Show in graph" centres the node, shows its label and selects it', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: /^Node 17 / }).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()
    await waitForGraph(page)
    await expect.poll(async () => (await graphNode(page, id(17))).lit).toBe(true)
    await expect.poll(async () => (await graphNode(page, id(17))).label.opacity).toBeGreaterThan(0)
    // In the middle of what the sidebar leaves: x to within a few pixels once
    // the layout settles, y between the title bar and the bottom.
    const [vw, vh, sidebar] = await page.evaluate(() => [
      innerWidth,
      innerHeight,
      document.querySelector('.sidebar:not(.sidebar--hidden)')?.getBoundingClientRect().width ?? 0,
    ])
    await expect
      .poll(async () => Math.abs((await graphNode(page, id(17))).sx - (sidebar + vw) / 2) < 4)
      .toBe(true)
    const y = (await graphNode(page, id(17))).sy / vh
    expect(y).toBeGreaterThan(0.4)
    expect(y).toBeLessThan(0.65)
  } finally {
    await ws.close()
  }
})

test('"Show in graph" is offered for a block the graph draws alone; on a tag, its tag', async () => {
  // Your word, 2026-10-16: "Show in Graph" on a plain row opened a graph
  // with no node for it. A plain row isn't offered it, in the menu or the
  // palette; a linked row is, and a tag's own row shows its tag's node.
  const ANA = 'gs000000-0000-4000-a000-0000000000a1'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a plain row
*** Ana  :person:
${drawer(ANA)}*** knows [[id:${ANA}][Ana]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const menuOf = async (text: RegExp) => {
      await page.locator('.block-editor-input', { hasText: text }).first().click({ button: 'right' })
      await expect(page.locator('.block-context-menu-item').first()).toBeVisible()
      const labels = await page.locator('.block-context-menu-item').allTextContents()
      await page.keyboard.press('Escape')
      await expect(page.locator('.block-context-menu-item')).toHaveCount(0)
      return labels.map((l) => l.trim())
    }
    expect(await menuOf(/^a plain row$/)).not.toContain('Show in graph')
    expect(await menuOf(/^knows /)).toContain('Show in graph')
    expect(await menuOf(/^Ana$/)).toContain('Show in graph')

    // The palette, with the caret in the row, says the same.
    const paletteOf = async (text: RegExp) => {
      await page.locator('.block-editor-input', { hasText: text }).first().click()
      await page.keyboard.press('ControlOrMeta+k')
      await expect(page.locator('.palette-item-name').first()).toBeVisible()
      const names = await page.locator('.palette-item-name').allTextContents()
      await page.keyboard.press('Escape')
      return names
    }
    expect(await paletteOf(/^a plain row$/)).not.toContain('Show in graph')
    expect(await paletteOf(/^Ana$/)).toContain('Show in graph')

    // A tag's row: the graph opens on its tag's node, selected.
    await gotoSection(page, 'Tags')
    await page.locator('.block-editor-input', { hasText: /^person$/ }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()
    await waitForGraph(page)
    await expect.poll(async () => (await graphNode(page, 'tag:person')).lit).toBe(true)
  } finally {
    await ws.close()
  }
})

test('the graph takes in a write, made while it was hidden or while it shows', async () => {
  // Your report, 2026-10-16: a row cloned into today showed in the graph
  // only after a restart. The graph read its data again on its own topic,
  // which Reset layout alone bumped.
  const A = 'gs000000-0000-4000-a000-0000000000b1'
  const B = 'gs000000-0000-4000-a000-0000000000b2'
  const C = 'gs000000-0000-4000-a000-0000000000b3'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer('gs000000-0000-4000-a000-0000000000a1')}*** Alpha
${drawer(A)}*** Beta
${drawer(B)}*** Gamma
${drawer(C)}`)
  try {
    const { page } = ws
    const link = (from: string, to: string, text: string) =>
      page.evaluate(([id, content]) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph
        .invoke('update_block', { id, content, blockType: null, labels: 'now' }), [from, `${text} [[id:${to}][x]]`])
    const has = async (id: string) => (await waitForGraph(page)).nodes.some((n) => n.id === id)
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    expect(await has(A)).toBe(false)
    // Written while the graph is hidden: there at the next show.
    await gotoSection(page, 'Notebook')
    await link(B, A, 'Beta')
    await page.waitForTimeout(1500)
    await gotoSection(page, 'Graph')
    await expect.poll(() => has(A)).toBe(true)
    expect(await has(B)).toBe(true)
    // Written while it shows: there once the writes pause.
    expect(await has(C)).toBe(false)
    await link(C, A, 'Gamma')
    await expect.poll(() => has(C), { timeout: 5000 }).toBe(true)
  } finally {
    await ws.close()
  }
})
