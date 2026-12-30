// The list of renamed nodes on a computer that doesn't write the files
// (backlog #65): it follows the list of the computer that does.

import { describe, expect, it } from 'vitest'
import { withIndex } from '../../../test-support/with-index.js'
import { clearWrittenElsewhere, listedBehind } from './labels-behind.js'

describe("a renamed node's list on a computer that doesn't write the files (#65)", () => {
  it('lets go of the nodes the writer no longer lists, their names with them, and keeps the ones it lists', () => {
    withIndex(null, ({ db }) => {
      const list = db.prepare('INSERT INTO labels_behind (id) VALUES (?)')
      const name = db.prepare('INSERT INTO labels_behind_names (id, name) VALUES (?, ?)')
      for (const id of ['node-1', 'node-2', 'node-3']) {
        list.run(id)
        name.run(id, `${id}, as it was named`)
      }
      expect(listedBehind(db)).toEqual(['node-1', 'node-2', 'node-3'])
      // The writer still owes node-2, and lists a node this computer never listed.
      expect(clearWrittenElsewhere(db, new Set(['node-2', 'node-9']))).toEqual(['node-1', 'node-3'])
      expect(listedBehind(db)).toEqual(['node-2'])
      expect(db.prepare('SELECT id FROM labels_behind_names ORDER BY id').pluck().all()).toEqual(['node-2'])
      // Nothing more to let go of.
      expect(clearWrittenElsewhere(db, new Set(['node-2']))).toEqual([])
      expect(listedBehind(db)).toEqual(['node-2'])
    })
  })
})
