// What a merge asks before it trashes a row's block: every reference of it, the links of an unplaced shared node's
// rows with them (macedotavares/aleph-backlog#2314). The count a person sees leaves those out, and a merge that went
// by it would break a link the node's document holds. What the main process answers is held in
// `electron/main/services/shared-references.test.ts`.

import { describe, expect, it } from 'vitest'
import { answerLocally } from '../lib/ipc.js'
import { canMergeAway } from './merge-guard.js'

/** A block in one place with no tag and no field, which a row of an unplaced node links to when `linked`. */
function block(linked: boolean): void {
  answerLocally((channel, args) => {
    if (channel === 'get_rendering_count') return Promise.resolve(1)
    if (channel === 'get_reference_count') return Promise.resolve(linked && args?.every === true ? 2 : 1)
    return Promise.resolve([])
  })
}

describe('a merge that would trash a block', () => {
  it('is refused for a link the person’s count leaves out', async () => {
    block(true)
    expect(await canMergeAway('a-row')).toBe(false)
  })

  it('goes ahead for a block nothing links to', async () => {
    block(false)
    expect(await canMergeAway('a-row')).toBe(true)
  })
})
