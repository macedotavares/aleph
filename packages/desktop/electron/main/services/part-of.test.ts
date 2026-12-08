// The part-of field (docs/plans/part-of-and-inverse.md): a holder of the
// field is part of its value, which chains. The value lists its parts under
// "Parts" until the field has a name, and the Part of clause follows the
// chain to a depth it sets, or all of it.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type FilterNode } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { getBlockReferences, getInverseRelations } from './references.js'
import { executeSearchQuery } from './search.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PT = 'po000000-0000-4000-a000-000000000001'
const LIS = 'po000000-0000-4000-a000-000000000002'
const ALF = 'po000000-0000-4000-a000-000000000003'
const RUA = 'po000000-0000-4000-a000-000000000004'
const LARDO = 'po000000-0000-4000-a000-000000000005'
const NORTH = 'po000000-0000-4000-a000-000000000006'
const SOUTH = 'po000000-0000-4000-a000-000000000007'
const SEARCH = 'po000000-0000-4000-a000-000000000008'
const COUNTRY = 'po000000-0000-4000-a000-000000000011'
const CITY = 'po000000-0000-4000-a000-000000000012'
const DISTRICT = 'po000000-0000-4000-a000-000000000013'
const MARKET = 'po000000-0000-4000-a000-000000000014'
const REGION = 'po000000-0000-4000-a000-000000000015'

const field = (extra = '') => `:TYPE: free\n:MULTI: false\n:VALUES: nodes\n${extra}`

// A street of Alfama, of Lisbon, of Portugal, each link a part-of field;
// Lardo's market is Portugal, a field that is no part-of; North and South
// are each other's region, a loop; Lisbon has a second place, under Trips.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Portugal
${drawer(PT)}*** Lisbon
${drawer(LIS, `:country: [[id:${PT}][Portugal]]\n`)}*** Alfama
${drawer(ALF, `:city: [[id:${LIS}][Lisbon]]\n`)}*** Rua dos Remédios
${drawer(RUA, `:district: [[id:${ALF}][Alfama]]\n`)}*** Lardo
${drawer(LARDO, `:market: [[id:${PT}][Portugal]]\n`)}*** North
${drawer(NORTH, `:region: [[id:${SOUTH}][South]]\n`)}*** South
${drawer(SOUTH, `:region: [[id:${NORTH}][North]]\n`)}*** Trips
${drawer('po000000-0000-4000-a000-000000000009')}**** [[id:${LIS}][Lisbon]]
*** Places
${drawer(SEARCH, ':KIND: search\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** country
${drawer(COUNTRY, field(':PART_OF: t\n'))}*** city
${drawer(CITY, field(':INVERSE: Districts\n:PART_OF: t\n'))}*** district
${drawer(DISTRICT, field(':PART_OF: t\n'))}*** market
${drawer(MARKET, field())}*** region
${drawer(REGION, field(':PART_OF: t\n'))}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>, org = ORG): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-part-of-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, org)
    return await fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
  }
}

const partOf = (target: string, depth?: number): FilterNode => ({
  kind: 'relation',
  relation: 'part-of',
  target,
  ...(depth !== undefined ? { depth } : {}),
})
const found = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map((r) => r.block.content).sort()

describe('the part-of field', () => {
  it('reads :PART_OF: from the definition, and writes it last, only when on', () =>
    withCtx((ctx) => {
      expect(getPropertyDefinition(ctx, COUNTRY).partOf).toBe(true)
      expect(getPropertyDefinition(ctx, MARKET).partOf).toBe(false)
      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* city\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE: Districts\n:PART_OF: t\n:END:\n/)
      expect(text).not.toMatch(/\*\*\* market\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:PART_OF:/)
      updatePropertyDefinition(ctx, COUNTRY, { partOf: false })
      updatePropertyDefinition(ctx, MARKET, { partOf: true })
      const after = serializeWorkspace(ctx.db)
      expect(after).not.toMatch(/\*\*\* country\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:PART_OF:/)
      expect(after).toMatch(/\*\*\* market\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:PART_OF: t\n:END:\n/)
      return withCtx((again) => { expect(serializeWorkspace(again.db)).toBe(after) }, after)
    }))

  it('lists the direct parts under Parts until the field has a name, and leaves them out of References', () =>
    withCtx((ctx) => {
      const portugal = getInverseRelations(ctx, PT)
      expect(portugal.map((s) => s.name)).toEqual(['Parts'])
      expect(present(portugal[0]).entries.map((e) => e.block.id)).toEqual([LIS])
      // The field's own name wins.
      expect(getInverseRelations(ctx, LIS).map((s) => [s.name, s.entries.map((e) => e.block.id)])).toEqual([['Districts', [ALF]]])
      // Lardo's market is no part-of field: it stays in References.
      const refs = getBlockReferences(ctx, PT, 50, 0, 50, 0, 50, 0, null)
      expect(refs.appearsAsProperty.map((g) => g.propertyId)).toEqual([MARKET])
    }))
})

describe('the Part of clause', () => {
  it('follows the chain to its depth, or all of it, and leaves other fields out', () =>
    withCtx(async (ctx) => {
      expect(await found(ctx, partOf(PT, 1))).toEqual(['Lisbon'])
      expect(await found(ctx, partOf(PT, 2))).toEqual(['Alfama', 'Lisbon'])
      expect(await found(ctx, partOf(PT, 3))).toEqual(['Alfama', 'Lisbon', 'Rua dos Remédios'])
      expect(await found(ctx, partOf(PT))).toEqual(['Alfama', 'Lisbon', 'Rua dos Remédios'])
      expect(await found(ctx, partOf(ALF))).toEqual(['Rua dos Remédios'])
    }))

  it('ends a loop, and lists a part with two places once', () =>
    withCtx(async (ctx) => {
      expect(await found(ctx, partOf(NORTH, 1))).toEqual(['South'])
      expect(await found(ctx, partOf(NORTH))).toEqual(['North', 'South'])
      expect(await found(ctx, partOf(PT, 1))).toEqual(['Lisbon'])
    }))

  it('ends a branch at a part in the Trash', () =>
    withCtx(async (ctx) => {
      trashBlock(ctx, LIS)
      expect(await found(ctx, partOf(PT))).toEqual([])
    }))
})
