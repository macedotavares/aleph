// A person's quiet no (docs/plans/network.md, rule 22): what they declined
// and whom they blocked, kept on this computer over a restart.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { ana } from '../../../../relay/src/test-support/parties.js'
import { People } from './people.js'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const word = (room: string) => ({ type: 'granted' as const, room, node: '019b5a10-0000-7000-8000-00000000c010', owner: ana.key })

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-people-'))
  roots.push(root)
  return root
}

it('a declined node stays declined after a restart, and the next one arrives', () => {
  const dir = folder()
  new People(dir).refuse(word('a1'), 'decline')
  const again = new People(dir)
  expect(again.turnsAway(word('a1'))).toBe(true)
  expect(again.turnsAway(word('b2'))).toBe(false)
  expect(again.of(ana.key).blocked).toBe(false)
})

it('what a blocked person shared comes back once with Unblock, and what was declined doesn’t', () => {
  const dir = folder()
  const people = new People(dir)
  people.refuse(word('a1'), 'decline')
  people.note(ana.key, { blocked: true })
  people.refuse(word('b2'), 'block')
  const again = new People(dir)
  // The relay names every room again at the next connection.
  expect(['a1', 'b2', 'c3'].map((room) => again.turnsAway(word(room)))).toEqual([true, true, true])
  again.note(ana.key, { blocked: false })
  expect(
    again
      .takeUp(ana.key)
      .filter((held) => !again.turnsAway(held))
      .map(({ room }) => room),
  ).toEqual(['b2', 'c3'])
  expect(again.takeUp(ana.key)).toEqual([])
})
