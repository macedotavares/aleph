// Turning an ad-hoc key into a property, and back.
//
// docs/plans/tag-property-creation.md, S5. An ad-hoc key is a drawer key no
// definition's name slugs to: here `:Mood:` on two #journal blocks. Before
// S5 nothing in the app could give one a definition.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { getBlockProperties } from '../services/block-properties.js'
import { searchFieldCandidates } from '../services/typed-field-rows.js'
import { getPropertyDefinitions } from '../services/property-definitions.js'
import { promoteAdhocKey, unpromoteAdhocKey } from '../services/adhoc-properties.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { writtenLabel } from '../services/labels.js'
import { writtenValues } from '../../../test-support/org-text.js'
import { present } from '@aleph/shared'

const MONDAY = 'aa000000-0000-4000-a000-000000000001'
const TUESDAY = 'aa000000-0000-4000-a000-000000000002'
const ENERGY = 'a1000000-0000-4000-a000-000000000001'
const STAMP = '[2026-09-24 Thu 09:00]'

const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: ${STAMP}
:END:
*** Monday  :journal:
:PROPERTIES:
:ID: ${MONDAY}
:CREATED: ${STAMP}
:Mood: calm
:Energy level: high
:END:
*** Tuesday  :journal:
:PROPERTIES:
:ID: ${TUESDAY}
:CREATED: ${STAMP}
:Mood: tired
:energy: low
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:CREATED: ${STAMP}
:END:
*** journal
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** energy
:PROPERTIES:
:ID: ${ENERGY}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: true
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-adhoc-'))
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

/** A block's properties as `key → [definition name or null, values]`, each label as shown (EA15b part 2). */
function props(ctx: Ctx, blockId: string) {
  const names = new Map(getPropertyDefinitions(ctx).map(d => [d.id, d.name]))
  return Object.fromEntries(
    getBlockProperties(ctx, blockId)
      .filter(p => p.values.length > 0)
      .map(p => [p.key, [p.propertyId === null ? null : names.get(p.propertyId), p.values.map(v => writtenLabel(ctx.db, v.id) ?? v.value)]]),
  )
}

describe('promoteAdhocKey', () => {
  it('gives the key a Free field and links every row holding it', () => {
    const [receipt, monday, tuesday, type] = withCtx((ctx) => {
      expect(props(ctx, MONDAY)['Mood']).toEqual([null, ['calm']])
      const r = promoteAdhocKey(ctx, 'Mood')
      return [r, props(ctx, MONDAY), props(ctx, TUESDAY), getPropertyDefinitions(ctx).find(d => d.name === 'Mood')?.type]
    })
    expect(receipt.definitionCreated).toBe(true)
    expect(receipt.relinkedRowIds).toHaveLength(2)
    expect(monday['Mood']).toEqual(['Mood', ['calm']])
    expect(tuesday['Mood']).toEqual(['Mood', ['tired']])
    expect(type).toBe('free')
  })

  it('survives the file: the key’s heading names the property and loads back linked', () => {
    const [text, reloaded, twice] = withCtx((ctx) => {
      promoteAdhocKey(ctx, 'Mood')
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, props(ctx, MONDAY), serializeWorkspace(ctx.db)] as const
    })
    // The one-time diff: the key's heading in Monday's Properties outline
    // names the definition (docs/plans/fields-as-rows.md); the text value's
    // block, which has no place, is its heading there.
    const mood = (text: string) => writtenValues(text, MONDAY).filter(v => v.property === 'Mood')
    expect(mood(text).map(v => [v.definition !== null, v.title, v.id !== null])).toEqual([[true, 'calm', true]])
    expect(text).not.toContain(':Mood:')
    expect(reloaded['mood'] ?? reloaded['Mood']).toEqual(['Mood', ['calm']])
    expect(twice).toBe(text)
  })

  it('undo unlinks the rows, trashes the new property, and the key is written verbatim again', () => {
    const [monday, defs, text] = withCtx((ctx) => {
      const r = promoteAdhocKey(ctx, 'Mood')
      unpromoteAdhocKey(ctx, r)
      return [props(ctx, MONDAY), getPropertyDefinitions(ctx).map(d => d.name), serializeWorkspace(ctx.db)] as const
    })
    expect(monday['Mood']).toEqual([null, ['calm']])
    expect(defs).toEqual(['energy'])
    expect(writtenValues(text, MONDAY).filter(v => v.property === 'Mood').map(v => [v.definition, v.title])).toEqual([[null, 'calm']])
  })

  it('links to an existing property of exactly that name, creating none', () => {
    const [receipt, monday] = withCtx((ctx) => {
      const r = promoteAdhocKey(ctx, 'Energy level')
      return [r, props(ctx, MONDAY)]
    }, SOURCE.replace('*** energy\n', '*** Energy level\n'))
    expect(receipt.definitionCreated).toBe(false)
    expect(monday['Energy level']?.[0]).toBe('Energy level')
  })

  it('merges into a block’s existing row for the property, and undo splits it again', () => {
    // Monday holds `energy` (linked) AND `Energy level` (ad hoc). Renaming
    // the definition to "Energy level" first makes both the same property.
    withCtx((ctx) => {
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Energy level', ENERGY)
      const before = present(getBlockProperties(ctx, MONDAY).filter(p => p.propertyId === ENERGY)[0]).values.length
      const r = promoteAdhocKey(ctx, 'Energy level')
      expect(r.definitionId).toBe(ENERGY)
      expect(r.movedValues).toHaveLength(1)
      const merged = present(getBlockProperties(ctx, MONDAY).filter(p => p.propertyId === ENERGY)[0])
      expect(merged.values.length).toBe(before + 1)

      unpromoteAdhocKey(ctx, r)
      const split = present(getBlockProperties(ctx, MONDAY).filter(p => p.propertyId === ENERGY)[0])
      expect(split.values.length).toBe(before)
    }, SOURCE.replace(':energy: low\n', ':energy: low\n').replace(':Energy level: high\n', ':Energy level: high\n:energy: medium\n'))
  })

  it('refuses a key nothing holds', () => {
    withCtx((ctx) => {
      expect(() => promoteAdhocKey(ctx, 'nothing')).toThrow(/No ad-hoc key/)
    })
  })
})

describe('ad-hoc keys in the Fields picker', () => {
  it('lists the keys the tag’s blocks use, with counts, and counts them as an exact match', () => {
    withCtx((ctx) => {
      const all = searchFieldCandidates(ctx, 'journal', '')
      expect(all.adhocKeys).toEqual([
        { key: 'Mood', usageCount: 2 },
        { key: 'Energy level', usageCount: 1 },
      ])
      expect(searchFieldCandidates(ctx, 'journal', 'mood').exactMatch).toBe(true)
      expect(searchFieldCandidates(ctx, 'journal', 'mo').exactMatch).toBe(false)
    })
  })
})
