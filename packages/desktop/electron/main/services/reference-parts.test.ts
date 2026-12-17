// What a row's reference count is made of (`referenceParts`): the parts the
// badge's tooltip names add up to the count the row carries.

import { describe, expect, it } from 'vitest'
import { referenceParts } from './complete-rows.js'
import { getChildren } from './child-rows.js'
import { withIndex } from '../../../test-support/with-index.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HOST = 'rp000000-0000-4000-a000-000000000001'
const COMPANY = 'rp000000-0000-4000-a000-000000000011'
const OTHER = 'rp000000-0000-4000-a000-000000000012'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Hosting\n${drawer(HOST)}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** [[id:${HOST}][Hosting]]\n` +
  `*** Ana\n${drawer('rp000000-0000-4000-a000-000000000002', `:company: [[id:${HOST}][Hosting]]\n`)}` +
  `*** Rui\n${drawer('rp000000-0000-4000-a000-000000000003', `:company: [[id:${HOST}][Hosting]]\n`)}` +
  `*** Notes about [[id:${HOST}][Hosting]]\n${drawer('rp000000-0000-4000-a000-000000000004')}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** company\n${drawer(COMPANY, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}` +
  `*** other\n${drawer(OTHER, ':TYPE: free\n')}`

describe('referenceParts', () => {
  it('names the places, links and fields that make a count, and they add up to it', () => {
    withIndex(SOURCE, (ctx) => {
      const parts = referenceParts(ctx, HOST)
      expect(parts.fields).toBe(2)
      expect(parts.links).toBeGreaterThanOrEqual(1)
      expect(parts.tagged).toBe(0)
      const home = getChildren(ctx, '00000000-0000-0000-0000-000000000008')
      const clone = home.find((r) => r.block.id === HOST)
      expect(clone).toBeDefined()
      expect(parts.places + parts.links + parts.fields + parts.tagged).toBe(clone?.referenceCount)
    })
  })
})
