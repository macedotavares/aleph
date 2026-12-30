// The semantic index in the packaged app (docs/plans/s2-semantic-index.md):
// the worker indexes the workspace in the background, a search by meaning
// finds a note whatever its words or language, an edit is searchable after
// the save, and the vectors outlive a relaunch. Searched through Cmd+F's one
// list (`search_all`, docs/plans/s3-search-box.md), which asks the index for
// a query of three letters or more; its own channel went with the two lists.

import { expect, test } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { present, type BlockWithPlacement, type SemanticStatus } from '@aleph/shared'
import { launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-30 Wed 10:00]'
const { heading } = madeAt(STAMP)
const block = (id: string, text: string) => heading(3, text, id)
const TIRED_EN = 'bb000000-0000-4000-a000-000000000001'
const TIRED_PT = 'bb000000-0000-4000-a000-000000000002'
const COD = 'bb000000-0000-4000-a000-000000000003'
const SHOP = 'bb000000-0000-4000-a000-000000000004'
const BREAD = 'bb000000-0000-4000-a000-000000000005'

const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: ${STAMP}
:END:
${block(TIRED_EN, "i'm beat. off to bed")}${block(TIRED_PT, 'Estou estoirado, hoje deito-me cedo')}${block(COD, 'Receita de bacalhau com natas')}${block(SHOP, 'Reunião com a Marenor sobre a loja online')}${block(BREAD, 'Comprar pão e leite')}`

const invoke = <T>(page: Page, channel: string, args: Record<string, unknown> = {}) =>
  page.evaluate(([c, a]) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph.invoke(c, a), [channel, args] as const) as Promise<T>

async function indexed(page: Page): Promise<SemanticStatus> {
  const seen: { status?: SemanticStatus } = {}
  await expect.poll(async () => {
    const status = await invoke<SemanticStatus>(page, 'semantic_status')
    seen.status = status
    return status.total > 0 && status.indexed === status.total && !status.indexing
  }, { timeout: 60_000, intervals: [500] }).toBe(true)
  return present(seen.status)
}

const search = async (page: Page, query: string) =>
  (await invoke<BlockWithPlacement[]>(page, 'search_all', { query, limit: 3 })).map((r) => r.block.id)

test.describe('the semantic index', () => {
  test('indexes the workspace, finds by meaning, keeps up with an edit, and outlives a relaunch', async () => {
    test.setTimeout(180_000)
    const ws = await launchWith(ORG)
    try {
      const status = await indexed(ws.page)
      expect(status.model).toContain('bekko-embedding-v1-a25m')
      expect(status.error).toBeNull()

      // "tired" shares no word with either note, and one is in Portuguese.
      const tired = await search(ws.page, 'tired')
      expect([TIRED_EN, TIRED_PT]).toContain(tired[0])
      const cansado = await search(ws.page, 'cansado')
      expect([TIRED_EN, TIRED_PT]).toContain(cansado[0])
      expect((await search(ws.page, 'what to cook for dinner'))[0]).toBe(COD)

      // An edit reaches the index after the save.
      await invoke(ws.page, 'update_block', { id: BREAD, content: 'Marcar consulta no dentista', blockType: null })
      await expect.poll(async () => (await search(ws.page, 'appointment with the dentist'))[0],
        { timeout: 30_000, intervals: [500] }).toBe(BREAD)

      // The vectors live beside the index, and a relaunch finds them all.
      const folder = present(readdirSync(join(ws.dir, 'userdata', 'workspaces'))[0])
      expect(existsSync(join(ws.dir, 'userdata', 'workspaces', folder, 'vectors.db'))).toBe(true)
      const page = await ws.relaunch()
      await indexed(page)
      expect((await search(page, 'tired'))[0]).toMatch(/^bb000000/)
    } finally {
      await ws.close()
    }
  })
})
