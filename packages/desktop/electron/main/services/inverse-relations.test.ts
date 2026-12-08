// Inverse relations (docs/plans/part-of-and-inverse.md): a node that field
// values point at lists their holders under a name the field's definition
// gives (`:INVERSE:`), and they leave References' "Appears as".

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { getBlockReferences, getInverseRelations } from './references.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const LARDO = 'ir000000-0000-4000-a000-000000000001'
const ANA = 'ir000000-0000-4000-a000-000000000002'
const RUI = 'ir000000-0000-4000-a000-000000000003'
const OFFICE = 'ir000000-0000-4000-a000-000000000004'
const COMPANY = 'ir000000-0000-4000-a000-000000000011'
const EMPLOYER = 'ir000000-0000-4000-a000-000000000012'
const SITE = 'ir000000-0000-4000-a000-000000000013'

// Ana's company and Rui's employer are Lardo, both fields listed as People;
// the office's site is Lardo too, its field with no name.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Lardo
${drawer(LARDO)}*** Ana
${drawer(ANA, `:company: [[id:${LARDO}][Lardo]]\n`)}*** Rui
${drawer(RUI, `:employer: [[id:${LARDO}][Lardo]]\n`)}*** The office
${drawer(OFFICE, `:site: [[id:${LARDO}][Lardo]]\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** company
${drawer(COMPANY, ':TYPE: free\n:MULTI: false\n:INVERSE: People\n')}*** employer
${drawer(EMPLOYER, ':TYPE: free\n:MULTI: false\n:INVERSE: People\n')}*** site
${drawer(SITE, ':TYPE: free\n:MULTI: false\n')}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function withCtx<T>(fn: (ctx: Ctx) => T, org = ORG): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-inverse-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, org)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
  }
}

describe('inverse relations', () => {
  it('lists the holders under the name, two fields of one name in one section', () => {
    withCtx((ctx) => {
      const sections = getInverseRelations(ctx, LARDO)
      expect(sections.map((s) => s.name)).toEqual(['People'])
      expect(present(sections[0]).propertyIds.sort()).toEqual([COMPANY, EMPLOYER].sort())
      expect(
        present(sections[0])
          .entries.map((e) => e.block.id)
          .sort(),
      ).toEqual([ANA, RUI].sort())
    })
  })

  it('leaves a named field’s holders out of References, and keeps a field with no name there', () => {
    withCtx((ctx) => {
      const refs = getBlockReferences(ctx, LARDO, 50, 0, 50, 0, 50, 0, null)
      expect(refs.appearsAsProperty.map((g) => g.propertyId)).toEqual([SITE])
    })
  })

  it('reads the name from the definition, and writes it last in its drawer, only when set', () => {
    withCtx((ctx) => {
      expect(getPropertyDefinition(ctx, COMPANY).inverseName).toBe('People')
      expect(getPropertyDefinition(ctx, SITE).inverseName).toBeNull()
      const text = serializeWorkspace(ctx.db)
      expect(text).toMatch(/\*\*\* company\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE: People\n:END:\n/)
      expect(text).not.toMatch(/\*\*\* site\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE:/)
      updatePropertyDefinition(ctx, COMPANY, { inverseName: null })
      updatePropertyDefinition(ctx, SITE, { inverseName: '  Places  ' })
      const after = serializeWorkspace(ctx.db)
      expect(after).not.toMatch(/\*\*\* company\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE:/)
      expect(after).toMatch(/\*\*\* site\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE: Places\n:END:\n/)
      // And the file loads back to itself.
      withCtx((again) => {
        expect(serializeWorkspace(again.db)).toBe(after)
      }, after)
    })
  })

  // A Free field's value names its node when it is one mention; with words
  // beside the mention it only mentions it (docs/plans/one-field-type-for-writing.md).
  it('lists under the name a holder whose value is the node itself, and leaves one that mentions it beside words in References', () => {
    const WONG = 'ir000000-0000-4000-a000-000000000021'
    const A_FILM = 'ir000000-0000-4000-a000-000000000022'
    const ANOTHER = 'ir000000-0000-4000-a000-000000000023'
    const DIRECTOR = 'ir000000-0000-4000-a000-000000000024'
    const films = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Wong
${drawer(WONG)}*** A film
${drawer(A_FILM, `:director: Directed by [[id:${WONG}][Wong]]\n`)}*** Another film
${drawer(ANOTHER, `:director: [[id:${WONG}][Wong]]\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** director
${drawer(DIRECTOR, ':TYPE: free\n:MULTI: false\n:INVERSE: Films\n')}`
    withCtx((ctx) => {
      const sections = getInverseRelations(ctx, WONG)
      expect(sections.map((s) => s.name)).toEqual(['Films'])
      expect(present(sections[0]).entries.map((e) => e.block.id)).toEqual([ANOTHER])
      const refs = getBlockReferences(ctx, WONG, 50, 0, 50, 0, 50, 0, null)
      expect(refs.appearsAsProperty.map((g) => g.propertyId)).toEqual([DIRECTOR])
      expect(present(refs.appearsAsProperty[0]).entries.map((e) => e.block.id)).toEqual([A_FILM])
    }, films)
  })
})
