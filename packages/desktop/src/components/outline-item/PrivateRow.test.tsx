import { act, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SharedNodeDetails } from '@aleph/shared'
import { sharedHub, type HubMember } from '../../../test-support/shared-copies.js'
import { SharedNodesStore } from '../../services/shared-nodes.js'
import type { PrivateEntry } from '../../lib/private-rows.js'
import { PrivateRowIn } from './PrivateRow.js'

// The grey row of a node a shared list keeps a place for and this person
// doesn't have (docs/plans/private-rows.md): its words, whose node it says it
// is, and that nothing of it can be pressed, typed in or taken for a row.
// Where it stands among the rows is `lib/view-rows.test.ts`'s. Invented people.

const NODE = 'node-trip'
const ANA = 'person-ana'
const BEA = 'person-bea'
const CAI = 'person-cai'
const CARDS: HubMember[] = [
  { person: ANA, name: 'Ana Lima' },
  { person: BEA, name: 'Bea Sousa' },
  { person: CAI, name: 'Cai Rocha' },
]

/** The node as Bea's Aleph sees it, shared among `people`. */
const details = (people: readonly string[]): SharedNodeDetails => ({
  node: NODE,
  title: 'Trip plan',
  relay: 'wss://relay.example',
  online: true,
  opened: true,
  owner: ANA,
  role: 'edit',
  members: people.map((person) => ({ person, role: 'edit' as const })),
  you: BEA,
  keyed: true,
  invitations: [],
  unsent: 0,
  apart: null,
})

/** Bea's grey row of `entry`, once her copy of the node has the members' names. */
async function drawn(entry: PrivateEntry, people: readonly string[]): Promise<HTMLElement> {
  const hub = sharedHub([{ id: 'row-ferry', content: 'Book the ferry' }], NODE, CARDS)
  const { replica } = hub.window({ person: BEA, device: 'device-bea' })
  const store = new SharedNodesStore()
  store.take({ nodes: [details(people)], joins: [], requests: [], people: [], ended: [] })
  const { container } = render(<PrivateRowIn entry={entry} node={NODE} replica={replica} store={store} />)
  for (let i = 0; i < 300 && replica.people(NODE)?.names.get(ANA) === undefined; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  return container
}

describe('the grey row of a private node', () => {
  it('reads "private node" and names whose it is where one other person shares the list', async () => {
    const row = await drawn({ kind: 'private', id: 'x' }, [ANA, BEA])
    expect(row.textContent).toBe('private node')
    const words = row.querySelector('[role="note"]')
    expect(words?.getAttribute('title')).toBe('A node Ana Lima hasn’t shared')
    expect(words?.getAttribute('aria-label')).toBe('private node. A node Ana Lima hasn’t shared')
  })

  it('says another member where there are several, since the list doesn’t say whose it is', async () => {
    const row = await drawn({ kind: 'private', id: 'x' }, [ANA, BEA, CAI])
    expect(row.querySelector('[role="note"]')?.getAttribute('title')).toBe('A node another member hasn’t shared')
  })

  it('counts those past the first of a run', async () => {
    expect((await drawn({ kind: 'private-more', id: 'x', count: 1240 }, [ANA, BEA])).textContent).toBe('1,240 more private nodes')
    expect((await drawn({ kind: 'private-more', id: 'x', count: 1 }, [ANA, BEA])).textContent).toBe('1 more private node')
  })

  it('is no row to edit, select, drag or fold, and shows nothing of the id it stands for', async () => {
    const row = await drawn({ kind: 'private', id: 'the-hidden-id' }, [ANA, BEA])
    expect(row.querySelector('[contenteditable], [data-row-key], [data-row-block-id], [data-placement-id], button')).toBeNull()
    expect(row.querySelector('.outline-item-row')?.getAttribute('data-dnd-disabled')).toBe('true')
    expect(row.querySelector('.outline-item-bullet.is-inert')).not.toBeNull()
    expect(row.innerHTML).not.toContain('the-hidden-id')
  })
})
