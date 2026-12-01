// A search node opens whole (your Inbox, 2026-10-27, with a recording of
// Tarefas opening on Home): its Search panel grew with two of its six
// clauses, held, and the other four and the result landed in one frame, so
// the rows below moved twice. The open waits for the panel's query, as it
// waits for a row's children and its fields, and grows once.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-27 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const STATUS = 'so000000-0000-4000-a000-000000000001'
const SEARCH = 'so000000-0000-4000-a000-000000000002'
const notStatus = (raw: string) => `{"kind":"property","key":"status","op":"neq","values":[{"type":"free","raw":"${raw}"}]}`
const QUERY = `{"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["task"]},{"kind":"not","child":{"kind":"task","state":"done"}},${['parked', 'dropped', 'waiting', 'later'].map(notStatus).join(',')}]}}`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Write the thing  :task:
${drawer('so000000-0000-4000-a000-000000000003', ':status: in progress\n')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tasks
${drawer(SEARCH, `:KIND: search\n:QUERY: ${QUERY}\n`)}*** Below
${drawer('so000000-0000-4000-a000-000000000004')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** task
**** Fields
${drawer('so000000-0000-4000-a000-000000000005', ':KIND: fields\n')}***** [[ref:${STATUS}][status]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`

type Frame = { h: number; clauses: number; result: boolean }

test('a search node opens whole: no frame shows its body before its Search panel holds its clauses', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const item = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Tasks$/ }) }).first()
    await expect(item).toBeVisible()
    await expect(item.locator('.search-setup-panel')).toHaveCount(0)
    // The panel's query answers a little after the row's results, as it did
    // in your workspace: in this small one it answers first, and the race
    // never shows. Under the open's wait for what it reveals (200 ms).
    await ws.app.evaluate(({ ipcMain }) => {
      type Handler = (event: unknown, channel: string, args: unknown) => unknown
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers
      const inner = handlers.get('aleph:invoke')!
      handlers.set('aleph:invoke', async (event, channel, args) => {
        if (channel === 'get_search_query') await new Promise((resolve) => setTimeout(resolve, 120))
        return inner(event, channel, args)
      })
    })
    await page.evaluate(() => {
      const head = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === 'Tasks')!
      const own = head.closest('.outline-item')!
      const w = window as unknown as { frames: Frame[]; sampling: boolean }
      w.frames = []
      w.sampling = true
      const tick = () => {
        const body = own.querySelector(':scope > .outline-item-children')
        w.frames.push({
          h: body?.getBoundingClientRect().height ?? 0,
          clauses: own.querySelectorAll('.search-clause-row').length,
          result: (body?.textContent ?? '').includes('Write the thing'),
        })
        if (w.sampling) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await item.locator('.outline-item-toggle').first().click()
    await expect(item.locator('.search-clause-row')).toHaveCount(6)
    await page.waitForTimeout(600)
    const frames = await page.evaluate(() => {
      const w = window as unknown as { frames: Frame[]; sampling: boolean }
      w.sampling = false
      return w.frames
    })
    const shown = frames.filter((f) => f.h > 0.5)
    expect(shown.length).toBeGreaterThan(0)
    // Every frame that shows the body shows the panel whole, and the result.
    expect(shown.filter((f) => f.clauses < 6 || !f.result)).toEqual([])
    // It grew, over more than one frame, and never stood still short of its
    // height before growing again.
    const full = Math.max(...shown.map((f) => f.h))
    expect(shown.filter((f) => f.h < full - 0.5).length).toBeGreaterThan(0)
    const stalls = shown.filter((f, i) => i >= 2 && f.h < full - 2 && Math.abs(f.h - shown[i - 1]!.h) < 0.1 && Math.abs(f.h - shown[i - 2]!.h) < 0.1)
    expect(stalls).toEqual([])
  } finally {
    await ws.close()
  }
})
