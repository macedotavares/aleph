// A node's other names (docs/plans/other-names.md): the labels that follow
// each name, a rename that relabels once when the edit ends, Make main, and
// the readers that find a node by any of its names.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getBlock } from './block-reads.js'
import { updateBlock } from './block-edits.js'
import { searchBlocks } from './block-search.js'
import { linkUnlinkedMention } from './mention-links.js'
import type { Ctx } from './context.js'
import { settleAllLabels, settleLabels, writtenLabel } from './labels.js'
import { makeMainName, mayHaveOtherNames, restoreNames, setOtherNames } from './other-names.js'
import { getUnlinkedMentions } from './unlinked-mentions.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const MARTA = 'aa000000-0000-4000-a000-000000000001'
const DINNER = 'aa000000-0000-4000-a000-000000000002'
const CALLED = 'aa000000-0000-4000-a000-000000000003'
const NICK = 'aa000000-0000-4000-a000-000000000004'
const PLAIN = 'aa000000-0000-4000-a000-000000000005'
const ME = 'aa000000-0000-4000-a000-000000000006'
const SPOUSE = 'aa000000-0000-4000-a000-000000000007'
const TAG = 'aa000000-0000-4000-a000-000000000008'

/**
 * "marta", also "Sofi" (written twice, and her own name once), mentioned
 * three ways: by her name, by a label of the user's own ("Marta"), and by her
 * other name. One row says "Sofi" unlinked; one field holds her as a value.
 */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** marta\n${drawer(MARTA, ':ALIASES: Sofi marta Sofi\n')}` +
  `*** Jantar com [[id:${MARTA}][marta]] hoje\n${drawer(DINNER)}` +
  `*** Liguei à [[id:${MARTA}][Marta]]\n${drawer(CALLED)}` +
  `*** A [[id:${MARTA}][Sofi]] riu-se\n${drawer(NICK)}` +
  `*** a Sofi disse que sim\n${drawer(PLAIN)}` +
  `*** Eu\n${drawer(ME, `:spouse: [[id:${MARTA}][marta]]\n`)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** pessoa\n${drawer(TAG)}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** spouse\n${drawer(SPOUSE, ':TYPE: free\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-other-names-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const text = (ctx: Ctx, id: string) => getBlock(ctx, id).content
/** The value's label as the file writes it: a label that follows Marta is stored empty (EA15b part 2). */
const valueLabel = (ctx: Ctx) =>
  writtenLabel(ctx.db, ctx.db.prepare('SELECT id FROM block_property_values WHERE ref_block_id = ?').pluck().get(MARTA) as string)

describe('other names in the file', () => {
  it('load trimmed to the names kept: no repeat, not the main name', () => {
    withCtx((ctx) => {
      expect(getBlock(ctx, MARTA).aliases).toEqual(['Sofi'])
    })
  })

  it('write back after the times, quoted where they hold a space, and load again', () => {
    withCtx((ctx) => {
      setOtherNames(ctx, MARTA, ['Sofi', 'Marta T.'], [])
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain(':ALIASES: Sofi "Marta T."\n')
      withCtx((again) => {
        expect(getBlock(again, MARTA).aliases).toEqual(['Sofi', 'Marta T.'])
      }, file)
    })
  })

  it("a tag's are dropped at load", () => {
    const source = SOURCE.replace(`*** pessoa\n${drawer(TAG)}`, `*** pessoa\n${drawer(TAG, ':ALIASES: people\n')}`)
    withCtx((ctx) => {
      expect(getBlock(ctx, TAG).aliases).toBeUndefined()
    }, source)
  })
})

describe('a rename relabels once, when the edit ends', () => {
  it('typing saves leave the labels; settling relabels what said the old name', () => {
    withCtx((ctx) => {
      updateBlock(ctx, MARTA, 'Marta', null, { labels: 'later' })
      updateBlock(ctx, MARTA, 'Marta Pereira', null, { labels: 'later' })
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
      expect(valueLabel(ctx)).toBe('marta')

      settleLabels(ctx, MARTA)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta Pereira]] hoje`)
      expect(valueLabel(ctx)).toBe('Marta Pereira')
      // The label the user wrote, which the typing passed through, stays.
      expect(text(ctx, CALLED)).toBe(`Liguei à [[id:${MARTA}][Marta]]`)
      // And so does the other name.
      expect(text(ctx, NICK)).toBe(`A [[id:${MARTA}][Sofi]] riu-se`)
    })
  })

  it('a write that is no typing relabels from the text before the typing', () => {
    withCtx((ctx) => {
      updateBlock(ctx, MARTA, 'Marta', null, { labels: 'later' })
      updateBlock(ctx, MARTA, 'Marta T', null)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta T]] hoje`)
      expect(text(ctx, CALLED)).toBe(`Liguei à [[id:${MARTA}][Marta]]`)
      // Nothing left waiting.
      settleLabels(ctx, MARTA)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta T]] hoje`)
    })
  })

  it('closing the workspace settles every block still waiting', () => {
    withCtx((ctx) => {
      updateBlock(ctx, MARTA, 'Marta Pereira', null, { labels: 'later' })
      settleAllLabels(ctx)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta Pereira]] hoje`)
    })
  })

  it('the main name taking an other name drops that one, and its mentions follow the main name', () => {
    withCtx((ctx) => {
      updateBlock(ctx, MARTA, 'Sofi', null)
      expect(getBlock(ctx, MARTA).aliases).toBeUndefined()
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Sofi]] hoje`)
      updateBlock(ctx, MARTA, 'Sofi T', null)
      expect(text(ctx, NICK)).toBe(`A [[id:${MARTA}][Sofi T]] riu-se`)
    })
  })

  it('an in-between state equal to an other name keeps it', () => {
    withCtx((ctx) => {
      updateBlock(ctx, MARTA, 'Sofi', null, { labels: 'later' })
      updateBlock(ctx, MARTA, 'Marta Pereira', null, { labels: 'later' })
      settleLabels(ctx, MARTA)
      expect(getBlock(ctx, MARTA).aliases).toEqual(['Sofi'])
      expect(text(ctx, NICK)).toBe(`A [[id:${MARTA}][Sofi]] riu-se`)
    })
  })
})

describe('setting other names', () => {
  it('an edited name takes its mentions with it; a removed one leaves them', () => {
    withCtx((ctx) => {
      expect(setOtherNames(ctx, MARTA, ['Sofí'], [{ from: 'Sofi', to: 'Sofí' }])).toEqual(['Sofí'])
      expect(text(ctx, NICK)).toBe(`A [[id:${MARTA}][Sofí]] riu-se`)
      expect(setOtherNames(ctx, MARTA, [], [])).toEqual([])
      expect(text(ctx, NICK)).toBe(`A [[id:${MARTA}][Sofí]] riu-se`)
    })
  })

  it('keeps them trimmed, apart, and off the main name', () => {
    withCtx((ctx) => {
      expect(setOtherNames(ctx, MARTA, [' Sofi ', 'marta', '', 'Sofi', 'mãe'], [])).toEqual(['Sofi', 'mãe'])
    })
  })

  it('a tag, a field and a block with no place take none', () => {
    withCtx((ctx) => {
      expect(mayHaveOtherNames(ctx, MARTA)).toBe(true)
      expect(mayHaveOtherNames(ctx, TAG)).toBe(false)
      expect(mayHaveOtherNames(ctx, SPOUSE)).toBe(false)
      expect(() => setOtherNames(ctx, TAG, ['people'], [])).toThrow(/this block takes no other names/)
    })
  })
})

describe('Make main', () => {
  it('swaps the names and changes no label; undo swaps them back', () => {
    withCtx((ctx) => {
      setOtherNames(ctx, MARTA, ['Sofi', 'Marta Pereira'], [])
      expect(makeMainName(ctx, MARTA, 'Marta Pereira')).toEqual({ content: 'Marta Pereira', names: ['Sofi', 'marta'] })
      expect(text(ctx, MARTA)).toBe('Marta Pereira')
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
      expect(valueLabel(ctx)).toBe('marta')

      // The old main name is now an other name: a rename leaves its mentions.
      updateBlock(ctx, MARTA, 'Marta M. Tavares', null)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
      updateBlock(ctx, MARTA, 'Marta Pereira', null)

      restoreNames(ctx, MARTA, 'marta', ['Sofi', 'Marta Pereira'])
      expect(getBlock(ctx, MARTA)).toMatchObject({ content: 'marta', aliases: ['Sofi', 'Marta Pereira'] })
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
    })
  })

  it('refuses a name the node does not have', () => {
    withCtx((ctx) => {
      expect(() => makeMainName(ctx, MARTA, 'Lola')).toThrow(/"Lola" is not one of its names/)
    })
  })
})

describe('finding a node by an other name', () => {
  it('the pickers list it once, with the names that matched where its own name did not', () => {
    withCtx((ctx) => {
      setOtherNames(ctx, MARTA, ['Sofi', 'Mãe'], [])
      // "marta" and Sofi both start with "sof": her own row alone, as the
      // @ menu lists it (your answer of 2026-10-22).
      const bySofi = searchBlocks(ctx, 'sof').filter((h) => h.block.id === MARTA)
      expect(bySofi).toHaveLength(1)
      expect(bySofi[0]?.matchedNames).toBeUndefined()
      const byMae = searchBlocks(ctx, 'mae').find((h) => h.block.id === MARTA)
      expect(byMae?.matchedNames).toEqual(['Mãe'])
      // A word inside a name starts a match too; the middle of one doesn't.
      setOtherNames(ctx, MARTA, ['a Mãe'], [])
      expect(searchBlocks(ctx, 'mae').find((h) => h.block.id === MARTA)?.matchedNames).toEqual(['a Mãe'])
      expect(searchBlocks(ctx, 'ae').find((h) => h.block.id === MARTA)).toBeUndefined()
    })
  })

  it('unlinked mentions list a row that says an other name, and link it as written', () => {
    withCtx((ctx) => {
      const ids = getUnlinkedMentions(ctx, MARTA, 50, 0).entries.map((e) => e.block.id)
      expect(ids).toContain(PLAIN)
      linkUnlinkedMention(ctx, PLAIN, MARTA)
      expect(text(ctx, PLAIN)).toBe(`a [[id:${MARTA}][Sofi]] disse que sim`)
    })
  })

  it('the link takes the longer name where two start at one place', () => {
    withCtx((ctx) => {
      setOtherNames(ctx, MARTA, ['Sofi', 'Sofi disse'], [])
      linkUnlinkedMention(ctx, PLAIN, MARTA)
      expect(text(ctx, PLAIN)).toBe(`a [[id:${MARTA}][Sofi disse]] que sim`)
    })
  })
})
