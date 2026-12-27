// A reference to one of the reader's own nodes that is live here (the N5 plan's
// D21) answers that node's id, and any other reference answers none.

import { rmSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { BOOKS, LIST, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import { readLocal } from '../identity/context.js'
import { setUp, sharedWorld } from '../identity/test-support.js'
import { ownOf } from './own.js'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('ownOf', () => {
  it('answers the reader’s live block for their own key, and none for another author, a missing block or no workspace', async () => {
    const computer = sharedWorld(roots, Date.now).computer('ana-desk')
    await setUp(computer)
    const local = readLocal(computer.dir)
    if (local.kind !== 'identity') throw new Error('the test computer has no identity')
    const person = local.state.person

    await withWorkspace(READING_LIST, (ctx) => {
      const own = ownOf({ identityDir: computer.dir, db: () => ctx.db })
      expect(own(person, LIST)).toBe(LIST)
      expect(own(person, BOOKS[0] ?? '')).toBe(BOOKS[0])
      expect(own('cd'.repeat(32), LIST)).toBeNull()
      expect(own(person, 'not-a-block')).toBeNull()
      expect(ownOf({ identityDir: computer.dir, db: () => null })(person, LIST)).toBeNull()
      expect(ownOf({ identityDir: '/nowhere', db: () => ctx.db })(person, LIST)).toBeNull()
    })
  })
})
