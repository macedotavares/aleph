import { beforeEach, describe, expect, it } from 'vitest'
import type { NetworkPerson } from '@aleph/shared'
import { arrange, heldInPlace, isResting, keepView, keptView, RESTING, type FollowedNode } from './following-view.js'

const person = (key: string, name: string): NetworkPerson => ({
  person: key,
  name,
  handle: key,
  domain: 'aleph.example',
  known: false,
  following: true,
  blocked: false,
})
const alice = person('a', 'Alice Moreau')
const bob = person('b', 'Bob Tan')
const row = (who: NetworkPerson, name: string, day: number): FollowedNode => ({
  node: { reference: { domain: 'aleph.example', author: who.person, id: name }, at: `2026-12-${String(day)}T10:00:00Z`, mark: null },
  person: who,
  name,
})
const rows = [row(alice, 'Walks to take', 27), row(bob, 'Bread, week by week', 28), row(alice, 'Books of 2026', 20)]
const shown = (view: Partial<typeof RESTING>) =>
  arrange(rows, { ...RESTING, ...view }).map((group) => [group.person?.name ?? null, group.nodes.map(({ name }) => name)])

describe('Following’s view', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('opens as one list of everyone’s nodes, the latest release first', () => {
    expect(shown({})).toEqual([[null, ['Bread, week by week', 'Walks to take', 'Books of 2026']]])
  })

  it('sorts by name either way', () => {
    expect(shown({ sort: 'text', desc: false })).toEqual([[null, ['Books of 2026', 'Bread, week by week', 'Walks to take']]])
    expect(shown({ sort: 'text', desc: true })).toEqual([[null, ['Walks to take', 'Bread, week by week', 'Books of 2026']]])
  })

  it('groups by person, each person’s nodes still sorted', () => {
    expect(shown({ group: 'person' })).toEqual([
      ['Alice Moreau', ['Walks to take', 'Books of 2026']],
      ['Bob Tan', ['Bread, week by week']],
    ])
  })

  it('sorts by person with each one’s latest first', () => {
    expect(shown({ sort: 'person', desc: false })).toEqual([[null, ['Walks to take', 'Books of 2026', 'Bread, week by week']]])
  })

  it('shows one person alone', () => {
    expect(shown({ only: 'b' })).toEqual([[null, ['Bread, week by week']]])
    expect(shown({ only: 'nobody' })).toEqual([])
  })

  it('is kept, and one that can’t be read is the one it opens with', () => {
    keepView({ ...RESTING, group: 'person' })
    expect(keptView().group).toBe('person')
    localStorage.setItem('aleph.followingView', '{"sort":"size"}')
    expect(isResting(keptView())).toBe(true)
    localStorage.setItem('aleph.followingView', 'no')
    expect(isResting(keptView())).toBe(true)
  })
})

describe('a list the pointer is on', () => {
  const node = (id: string, day: number, mark: 'new' | 'updated' | null = null) => ({
    reference: { domain: 'aleph.example', author: 'a', id },
    at: `2026-12-${String(day)}T10:00:00Z`,
    mark,
  })

  it('keeps each row where it is: one that left says so, one released again takes its mark, and a new one waits', () => {
    const before = new Map([['a', [node('Walks', 27), node('Books', 20)]]])
    const after = new Map([['a', [node('Maps', 29, 'new'), node('Books', 28, 'updated')]]])
    expect(heldInPlace(before, after).get('a')).toEqual([{ ...node('Walks', 27), gone: true }, node('Books', 20, 'updated')])
  })

  it('shows someone just followed at once', () => {
    expect(heldInPlace(new Map(), new Map([['a', [node('Walks', 27)]]])).get('a')).toEqual([node('Walks', 27)])
  })
})
