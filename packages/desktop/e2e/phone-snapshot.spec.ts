// The phone's snapshot (M2, docs/plans/m2-snapshot-and-captures.md), in the
// packaged app: the graph as the phone reads it, `.aleph/snapshot.json` in
// the workspace folder, written 10 s after the open, 10 s after the last
// save, and at quit, which runs the searches again for its save. A row's
// text comes as runs, a list's rows in the window's order, and a search node
// with its results: the phone never reads the org file.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { SNAPSHOT_FILE, type GraphSnapshot } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const ANA = 'ps000000-0000-4000-a000-000000000001'
const MARKED = 'ps000000-0000-4000-a000-000000000002'
const IDEA = 'ps000000-0000-4000-a000-000000000003'
const SEARCH = 'ps000000-0000-4000-a000-000000000004'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Ana
${drawer(ANA)}*** See *[[id:${ANA}][Ana]]* and run ~pnpm backlog~
${drawer(MARKED)}*** An idea  :idea:
${drawer(IDEA)}*** Ideas
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["idea"]}}\n')}`

/** The snapshot as the phone reads it, or null while there is none whole. */
function readSnapshot(dir: string): GraphSnapshot | null {
  try {
    return JSON.parse(readFileSync(join(dir, '.aleph', SNAPSHOT_FILE), 'utf8')) as GraphSnapshot
  } catch {
    return null
  }
}

const orgText = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')
const titles = (dir: string) => Object.values(readSnapshot(dir)?.nodes ?? {}).map(n => n.title)

async function typeInNewHomeRow(page: Page, text: string) {
  await gotoSection(page, 'Home')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
  await page.keyboard.type(text, { delay: 30 })
  await page.keyboard.press('Escape')
}

test('the snapshot follows the open, the saves and the quit, with runs, rows and results', async () => {
  const ws = await launchWith(ORG)
  try {
    // At open: none in the folder, so one follows, naming the file the index holds.
    await expect.poll(() => readSnapshot(ws.dir)?.orgSha256 ?? null, { timeout: 20_000 }).toBe(sha256(orgText(ws.dir)))
    const opened = readSnapshot(ws.dir)!
    expect(opened.resultsSha256).toBe(opened.orgSha256)
    expect(opened.roots.home).toBe(HOME)
    expect(opened.nodes[HOME]!.rows!.map(r => r.id)).toEqual([ANA, MARKED, IDEA, SEARCH])
    expect(opened.nodes[MARKED]).toMatchObject({
      title: 'See Ana and run pnpm backlog',
      runs: [
        { t: 'text', s: 'See ' },
        { t: 'link', s: 'Ana', id: ANA, em: ['bold'] },
        { t: 'text', s: ' and run ' },
        { t: 'code', s: 'pnpm backlog' },
      ],
    })
    expect(opened.nodes[ANA]!.runs).toBeUndefined()
    expect(opened.nodes[SEARCH]).toMatchObject({ kind: 'search', results: [IDEA] })
    expect(opened.tags['idea']).toMatchObject({ id: expect.any(String) })

    // An edit: saved a second later, and in the snapshot 10 s after the save.
    await typeInNewHomeRow(ws.page, 'typed for the phone')
    await expect.poll(() => orgText(ws.dir)).toContain('typed for the phone')
    await expect.poll(() => titles(ws.dir), { timeout: 20_000 }).toContain('typed for the phone')
    expect(readSnapshot(ws.dir)!.orgSha256).toBe(sha256(orgText(ws.dir)))

    // Typed just before quitting: the quit's own save, and its snapshot.
    await typeInNewHomeRow(ws.page, 'typed before quitting')
    await expect.poll(() => orgText(ws.dir)).toContain('typed before quitting')
    expect(titles(ws.dir)).not.toContain('typed before quitting')
    await ws.app.close()
    const quit = readSnapshot(ws.dir)!
    expect(quit.nodes[HOME]!.rows!.map(r => quit.nodes[r.id]!.title)).toContain('typed before quitting')
    expect(quit.orgSha256).toBe(sha256(orgText(ws.dir)))
    // Its searches ran again on the quit's file (the author's answer of 2026-10-21).
    expect(quit.resultsSha256).toBe(quit.orgSha256)
    expect(quit.nodes[SEARCH]).toMatchObject({ results: [IDEA] })
  } finally {
    await ws.close()
  }
})
