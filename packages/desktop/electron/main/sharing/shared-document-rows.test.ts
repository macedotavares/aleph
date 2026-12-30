// A shared node's document takes rows made, taken away and moved (docs/plans/shared-node.md, SN2 step 2): a record
// written for a row made, a list set to what the index holds, both taken by another copy, which hears whose list and
// whose record changed, and names what an import changed for the take that writes it into the index (D1).

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PRIVATE_NODE_LABEL, type LabelOf } from '@aleph/shared'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { openSharedDocument, type SeedRow, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const TRIP = '019b5a10-0000-7000-8000-00000000d001'
const FERRY = '019b5a10-0000-7000-8000-00000000d002'
const PACK = '019b5a10-0000-7000-8000-00000000d003'
const TIDE = '019b5a10-0000-7000-8000-00000000d004'
const CREATED = Date.parse('2026-09-30T12:00:00Z')
const labelOf: LabelOf = () => PRIVATE_NODE_LABEL

const roots: string[] = []
const open: SharedDocument[] = []

afterEach(() => {
  for (const document of open.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function newDocument(peer: bigint): SharedDocument {
  const root = mkdtempSync(join(tmpdir(), 'aleph-shared-rows-'))
  roots.push(root)
  const document = openSharedDocument(join(root, 'doc.db'), peer)
  open.push(document)
  return document
}

const row = (id: string, content: string, children: string[] = []): SeedRow => ({
  id,
  created: CREATED,
  updated: CREATED,
  kind: null,
  content,
  children: children.map((b) => ({ b })),
})

/** An owner's document with a trip plan of two rows, and a member's copy of it. */
function pair(): { owner: SharedDocument; member: SharedDocument } {
  const owner = newDocument(1n)
  const card = testActor(ana, anaDesktop, 'Ana Lima').card()
  if (card === null) throw new Error('the test actor has no card')
  owner.seed([row(TRIP, 'Trip plan', [FERRY, PACK]), row(FERRY, 'Book the ferry'), row(PACK, 'Pack the maps')], card)
  const member = newDocument(2n)
  member.take(owner.snapshot())
  member.structureTaken()
  return { owner, member }
}

/** What `from` gained since `to` last heard of it, taken by `to`. */
const pass = (from: SharedDocument, to: SharedDocument): void => {
  to.take(from.updatesSince(to.version()))
}

describe('rows made, taken away and moved in a shared document', () => {
  it('writes a row made and its place, and the copy that takes them hears whose list and whose record changed', () => {
    const { owner, member } = pair()
    expect(owner.putRow({ id: TIDE, created: CREATED, updated: CREATED, kind: null, content: 'Check the *tide*' })).toBe(true)
    expect(owner.putRow({ id: TIDE, created: CREATED, updated: CREATED, kind: null, content: 'Another text' })).toBe(false)
    owner.setChildren(TRIP, [{ b: FERRY }, { b: TIDE }, { b: PACK }], () => null)
    pass(owner, member)
    expect(member.structureTaken()).toEqual({ lists: [TRIP], rows: [TIDE] })
    expect(member.structureTaken()).toEqual({ lists: [], rows: [] })
    expect(member.children(TRIP)).toEqual([{ b: FERRY }, { b: TIDE }, { b: PACK }])
    expect(member.rowContent(TIDE, labelOf)).toBe('Check the *tide*')
  })

  it('gives a row its first list, moves a row between lists with where it came from, and takes a row away', () => {
    const { owner, member } = pair()
    // The member puts the maps under the ferry: out of one list, into another that the ferry never had.
    member.setChildren(TRIP, [{ b: FERRY }], () => null)
    member.setChildren(FERRY, [{ b: PACK }], () => ({ from: TRIP, t: 5, p: 'laptop' }))
    pass(member, owner)
    expect(owner.structureTaken()).toEqual({ lists: [TRIP, FERRY], rows: [] })
    expect(owner.children(FERRY)).toEqual([{ b: PACK, from: TRIP, t: 5, p: 'laptop' }])
    expect(owner.children(TRIP)).toEqual([{ b: FERRY }])
    // The owner takes the ferry away, and the maps under it.
    owner.setChildren(TRIP, [], () => null)
    expect(owner.dropRow(FERRY)).toBe(true)
    expect(owner.dropRow(PACK)).toBe(true)
    expect(owner.dropRow(PACK)).toBe(false)
    pass(owner, member)
    expect(member.structureTaken()).toEqual({ lists: [TRIP, FERRY], rows: [FERRY, PACK] })
    expect(member.rows()).toEqual([TRIP])
    expect(member.children(TRIP)).toEqual([])
    expect(member.children(FERRY)).toEqual([])
  })

  it('writes a row taken away and put back as it is put back, whatever its record held before', () => {
    const { owner, member } = pair()
    owner.setChildren(TRIP, [{ b: PACK }], () => null)
    owner.dropRow(FERRY)
    pass(owner, member)
    expect(member.has(FERRY)).toBe(false)
    owner.putRow({ id: FERRY, created: CREATED, updated: CREATED, kind: null, content: 'Book the night ferry' })
    owner.setChildren(TRIP, [{ b: PACK }, { b: FERRY }], () => null)
    pass(owner, member)
    expect(member.rowContent(FERRY, labelOf)).toBe('Book the night ferry')
    expect(member.children(TRIP)).toEqual([{ b: PACK }, { b: FERRY }])
  })

  it('names what an import changed for the take: the lists, the records and the rows put in a list', () => {
    const { owner, member } = pair()
    const at = member.point()
    // The owner puts a new row under the maps, and takes the ferry away.
    owner.putRow({ id: TIDE, created: CREATED, updated: CREATED, kind: null, content: 'Check the tide' })
    owner.setChildren(PACK, [{ b: TIDE }], () => null)
    owner.setChildren(TRIP, [{ b: PACK }], () => null)
    owner.dropRow(FERRY)
    pass(owner, member)
    const names = member.namesSince(at)
    expect([...names.lists].sort()).toEqual([PACK, TRIP].sort())
    expect([...names.records].sort()).toEqual([FERRY, TIDE].sort())
    expect([...names.inserted]).toEqual([TIDE])
    expect(member.namesSince(member.point()).lists.size).toBe(0)
  })
})
