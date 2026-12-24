// A row made a code block in a language on one computer as the other made it
// a formula (backlog #1848). A merge keeps each field's latest write, so it
// could join the formula to the language, which the files write only for a
// code block: the computer that writes the files saved the formula without
// it, and a computer new to the workspace, loading those files and reading
// what the logs changed past the base, held the formula without the language
// the others' indexes held. The same merge could keep the code's lines in the
// formula's text, which the files write on one line (backlog #1874). The
// computer that writes the files settles both as it takes the merge
// (`merge-upkeep.ts`), as a kind change on one computer does.

import { describe, expect, it } from 'vitest'
import { CODE_KIND, FORMULA_KIND } from '@aleph/shared'
import { setBlockNote, updateBlock } from '../services/block-edits.js'
import { setCodeHeader } from '../services/code-blocks.js'
import { setBlockKind } from '../services/search.js'
import { WRITE } from '../../../test-support/writer-workspace.js'
import { exchange, loadsAsSaved, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

/** Edits enough to `WRITE` on `d` that the kind it gives the row next wins the merge. */
function editsFirst(d: Device): void {
  for (const note of ['One', 'Two', 'Three']) {
    setBlockNote(d.ctx, WRITE, note)
    settled(d)
  }
}

/** The code the row is given, on lines of its own, as a code block holds it. */
const CODE = 'print(1)\n  print(2)\n'

/**
 * The two computers read alike, and each one's `WRITE` with how a load of
 * its files reads otherwise than its index: none, so a computer joining from
 * them reads the row as the others.
 */
function held(a: Device, b: Device): Array<{ row: unknown; load: string[] }> {
  same(a, b, 'after')
  return [a, b].map((d) => ({
    row: d.ctx.db.prepare('SELECT kind, code_header, content FROM blocks WHERE id = ?').get(WRITE),
    load: loadsAsSaved(d.ctx.db),
  }))
}

/** What `held` gives when both hold `row` and their files load as their indexes. */
const both = (row: { kind: string | null; code_header: string | null; content: string }) => [
  { row, load: [] },
  { row, load: [] },
]

describe('a row made code in a language on one computer as the other made it a formula', () => {
  for (const [wins, header, text] of [
    // The formula's text on one line, as the files write it and a kind change leaves it.
    [FORMULA_KIND, null, 'print(1)   print(2)'],
    [CODE_KIND, 'python', CODE],
  ] as const) {
    for (const writer of ['a', 'b'] as const) {
      it(`the ${wins} wins the merge and keeps ${header ?? 'no language'} and its text, on both and in the files, ${writer} writing them`, async () => {
        await withDevices(
          (a, b) => {
            if (wins === CODE_KIND) editsFirst(a)
            setBlockKind(a.ctx, WRITE, CODE_KIND)
            setCodeHeader(a.ctx, WRITE, 'python')
            updateBlock(a.ctx, WRITE, CODE, null)
            settled(a)
            if (wins === FORMULA_KIND) editsFirst(b)
            setBlockKind(b.ctx, WRITE, FORMULA_KIND)
            settled(b)
            exchange([a, b])
            expect(held(a, b)).toEqual(both({ kind: wins, code_header: header, content: text }))
          },
          writer === 'a' ? [true, false] : [false, true],
        )
      })
    }
  }
})

describe('a code block turned into text on one computer as the other wrote its code again', () => {
  for (const writer of ['a', 'b'] as const) {
    it(`the text keeps the later code on one line, on both and in the files, ${writer} writing them`, async () => {
      await withDevices(
        (a, b) => {
          setBlockKind(a.ctx, WRITE, CODE_KIND)
          updateBlock(a.ctx, WRITE, CODE, null)
          settled(a)
          exchange([a, b])
          setBlockKind(a.ctx, WRITE, null)
          settled(a)
          editsFirst(b)
          updateBlock(b.ctx, WRITE, 'print(3)\n  print(4)\n', null)
          settled(b)
          exchange([a, b])
          expect(held(a, b)).toEqual(both({ kind: null, code_header: null, content: 'print(3)   print(4)' }))
        },
        writer === 'a' ? [true, false] : [false, true],
      )
    })
  }
})
