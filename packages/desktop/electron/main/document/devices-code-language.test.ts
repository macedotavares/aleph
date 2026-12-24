// A row made a code block in a language on one computer as the other made it
// a formula (backlog #1848). A merge keeps each field's latest write, so it
// could join the formula to the language, which the files write only for a
// code block: the computer that writes the files saved the formula without
// it, and a computer new to the workspace, loading those files and reading
// what the logs changed past the base, held the formula without the language
// the others' indexes held. The computer that writes the files settles it as
// it takes the merge (`merge-upkeep.ts`), as a kind change on one computer does.

import { describe, expect, it } from 'vitest'
import { CODE_KIND, FORMULA_KIND } from '@aleph/shared'
import { setBlockNote } from '../services/block-edits.js'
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

describe('a row made code in a language on one computer as the other made it a formula', () => {
  for (const [wins, header] of [
    [FORMULA_KIND, null],
    [CODE_KIND, 'python'],
  ] as const) {
    for (const writer of ['a', 'b'] as const) {
      it(`the ${wins} wins the merge and keeps ${header ?? 'no language'}, on both and in the files, ${writer} writing them`, async () => {
        await withDevices(
          (a, b) => {
            if (wins === CODE_KIND) editsFirst(a)
            setBlockKind(a.ctx, WRITE, CODE_KIND)
            setCodeHeader(a.ctx, WRITE, 'python')
            settled(a)
            if (wins === FORMULA_KIND) editsFirst(b)
            setBlockKind(b.ctx, WRITE, FORMULA_KIND)
            settled(b)
            exchange([a, b])
            for (const d of [a, b]) {
              expect(d.ctx.db.prepare('SELECT kind, code_header FROM blocks WHERE id = ?').get(WRITE)).toEqual({ kind: wins, code_header: header })
              // A load of the files reads the row as the index does, so a
              // computer joining from them reads it as the others.
              expect(loadsAsSaved(d.ctx.db)).toEqual([])
            }
            same(a, b, 'after')
          },
          writer === 'a' ? [true, false] : [false, true],
        )
      })
    }
  }
})
