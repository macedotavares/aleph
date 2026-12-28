// An edit another path made to a row a member changed too (docs/plans/
// shared-node.md, D42), in a node of many rows: the merge works on a copy of
// the row alone, so this process's hold follows the row and not the
// document. Forked whole at the row's last write, it held the main process
// 240 to 740 ms a row at 10,000 rows. `ALEPH_SHARE_MEASURE` names a file the
// holds are written to.

import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PRIVATE_NODE_LABEL, type LabelOf, type SignedProfile } from '@aleph/shared'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { onTheMac } from '../../../test-support/on-the-mac.js'
import { openSharedDocument, type SeedRow, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const MEASURE = process.env['ALEPH_SHARE_MEASURE']
const CREATED = Date.parse('2026-09-30T12:00:00Z')
const NODE = '019b5a10-0000-7000-8000-0000000e0000'
const rowId = (at: number): string => `019b5a10-0000-7000-8000-${String(at + 1).padStart(12, '0')}`
const rowText = (at: number): string => `Row ${String(at)} of the plan, with a *bold* word and as many words as a line of notes holds`
const labelOf: LabelOf = () => PRIVATE_NODE_LABEL

const roots: string[] = []
const open: SharedDocument[] = []

afterEach(() => {
  for (const document of open.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function newDocument(peer: bigint): SharedDocument {
  const root = mkdtempSync(join(tmpdir(), 'aleph-row-merge-'))
  roots.push(root)
  const document = openSharedDocument(join(root, 'doc.db'), peer)
  open.push(document)
  return document
}

function card(): SignedProfile {
  const made = testActor(ana, anaDesktop, 'Ana Lima').card()
  if (made === null) throw new Error('the test actor has no card')
  return made
}

/** A node of `count` rows, each a line of notes with a bold word, and a member's copy of it. */
function plan(count: number): { document: SharedDocument; bea: SharedDocument } {
  const rows: SeedRow[] = Array.from({ length: count }, (_, at) => ({
    id: rowId(at),
    created: CREATED,
    updated: CREATED,
    kind: null,
    content: rowText(at),
    children: [],
  }))
  const node: SeedRow = {
    id: NODE,
    created: CREATED,
    updated: CREATED,
    kind: null,
    content: 'A plan of many rows',
    children: rows.map((row) => ({ b: row.id })),
  }
  const document = newDocument(1n)
  document.seed([node, ...rows], card())
  document.save()
  const bea = newDocument(2n)
  bea.take(document.snapshot())
  return { document, bea }
}

describe('an edit another path made to a row a member changed too, in a node of many rows', () => {
  for (const count of [2000, 10_000]) {
    it(`${count.toLocaleString('en')} rows: merged with the member's words kept, this process held under 250 ms a row`, () => {
      const { document, bea } = plan(count)
      const holds: number[] = []
      for (const at of [3, Math.floor(count / 2), count - 1]) {
        const base = rowText(at)
        // Bea adds words at the end of the row, and they reach this copy before the other path's edit is merged.
        bea.setTextFrom(rowId(at), `${base}, and a note from Bea`, null)
        document.take(bea.updatesSince(document.version()))
        // The other path wrote from the text the index was last given: it changed the first word.
        const outside = base.replace(/^Row/, 'Line')
        const began = performance.now()
        const peer = document.setTextFrom(rowId(at), outside, base)
        holds.push(performance.now() - began)
        expect(peer).not.toBeNull()
        expect(document.rowContent(rowId(at), labelOf)).toBe(`${outside}, and a note from Bea`)
      }
      if (MEASURE !== undefined) appendFileSync(MEASURE, `${JSON.stringify({ rows: count, merge: holds })}\n`)
      expect(Math.max(...holds)).toBeLessThan(onTheMac(250))
    }, 120_000)
  }
})
