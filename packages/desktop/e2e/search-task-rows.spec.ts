// A search node's task rows paint with their checkboxes (TASKS.md,
// 2026-10-09: the rows first rendered without them, and the boxes landed a
// few frames later with a small layout shift). A result row carries its
// task state as a page's rows do, so nothing grows after the first paint.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const SEARCH = 'st000000-0000-4000-a000-000000000001'
const TASK = 'st000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tarefas
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"task","state":"any"}}\n')}*** TODO Water the plants
${drawer(TASK)}*** DONE Pay rent
CLOSED: [2026-10-05 Mon 10:00]
*** Notes
`

test('a search node\'s task rows mount with their checkboxes, and their height never changes after', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Watch the result row from the frame it appears: its checkbox, and its height.
    const recording = page.evaluate((id) => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise<Array<{ box: boolean; height: number }>>((resolve) => {
      const frames: Array<{ box: boolean; height: number }> = []
      const start = performance.now()
      const tick = () => {
        const rows = document.querySelectorAll(`.outline-item-row[data-row-block-id="${id}"]`)
        // The result row: the one under the search node, after the row in Home.
        const row = rows.length > 1 ? inPage(rows[rows.length - 1]) : null
        if (row) frames.push({ box: row.querySelector(':scope > .task-checkbox') !== null, height: Math.round(row.getBoundingClientRect().height) })
        if (performance.now() - start < 1500) requestAnimationFrame(tick)
        else resolve(frames)
      }
      requestAnimationFrame(tick)
    }) }, TASK)
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().click()
    const frames = await recording
    expect(frames.length, 'the result row showed').toBeGreaterThan(5)
    // The checkbox is there from the first frame the row is, and the row's
    // height never changes after that.
    expect(present(frames[0]).box, JSON.stringify(frames.slice(0, 5))).toBe(true)
    expect(new Set(frames.map((f) => f.height)).size, JSON.stringify(frames)).toBe(1)
  } finally {
    await ws.close()
  }
})
