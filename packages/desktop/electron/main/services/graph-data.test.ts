// What the graph draws, from a loaded workspace.
//
// A tag's Fields container is configuration, and its bindings are reference
// placements of the property definitions: until 2026-09-28 the graph drew
// the container and every bound property as nodes. And a day node was
// labelled with its number alone.

import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { v73 } from '../db/migrations/v73.js'
import { loadWorkspace } from '../org-sync/load.js'
import { WorkspaceCopies } from '../workspace-files.js'
import { PlacesCopy, placesHere } from '../graph-places.js'
import type { Ctx } from './context.js'
import { writeGraphPositions } from './graph.js'
import { buildGraph, getGraphMembership, keepLayout, settleGraph } from './graph-kept.js'
import { readGraph } from '../../../test-support/graph-read.js'
import { restoreBlock, trashBlock } from './trash.js'
import { addTag } from './tag-edits.js'
import { createBlock } from './block-edits.js'
import { createPlacement, removePlacement } from './placement-edits.js'
import { pinBlock } from './favorites.js'
import { moveHomeToShared } from './shared-home.js'
import { setSharedRoom, type SharedRoom } from '../db/shared-rows.js'
import { GRAPH_NODE_BLOCK, HOME_BLOCK_ID as HOME_ID } from '@aleph/shared'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const FIELDS = 'fa000000-0000-4000-a000-000000000001'
const ROLE = 'fa000000-0000-4000-a000-000000000002'
const ANA = 'fa000000-0000-4000-a000-000000000003'
const RUI = 'fa000000-0000-4000-a000-000000000004'
const DAY = 'fa000000-0000-4000-a000-000000000005'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** Rui knows [[id:${ANA}][Ana]]
${drawer(RUI)}*** Met on [[id:${DAY}][Friday, 25 September]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-25 Friday
${drawer(DAY)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
**** Fields
${drawer(FIELDS, ':KIND: fields\n')}***** [[ref:${ROLE}][role]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** role
${drawer(ROLE, ':TYPE: free\n:MULTI: false\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

/** `fn` on a loaded index, its folder standing in for the workspace's. */
function withCtx<T>(source: string, fn: (ctx: Ctx, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-graph-'))
  // The workspace folder holds `home.org`: no write lands in one that doesn't (#1694).
  writeFileSync(join(dir, 'home.org'), '')
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} }, dir)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the graph', () => {
  it("leaves a tag's Fields container, and the properties it binds, out", () => {
    withCtx(SOURCE, ctx => {
      const { nodes, edges } = readGraph(ctx)
      const ids = nodes.map(n => n.id)
      expect(ids).not.toContain(FIELDS)
      expect(ids).not.toContain(ROLE)
      expect(edges.some(e => e.source === FIELDS || e.target === FIELDS)).toBe(false)
      // What content links still draws.
      expect(ids).toEqual(expect.arrayContaining([ANA, RUI, 'tag:person']))
    })
  })

  it('names a day node the way every other surface does', () => {
    // A day of another year is named with its year, so the clock goes to the fixture's.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 28, 9))
    withCtx(SOURCE, ctx => {
      const day = readGraph(ctx).nodes.find(n => n.id === DAY)
      expect(day?.label).toBe('Friday, 25 September')
    })
    vi.useRealTimers()
  })

  // TASKS.md, filed 2026-09-29: saved positions of deleted blocks were never
  // trimmed, though V12's comment says the graph's load trims them.
  it('trims the saved positions of nodes that are gone, and keeps the rest', () => {
    withCtx(SOURCE, ctx => {
      const GONE = 'fa000000-0000-4000-a000-0000000000ff'
      const save = ctx.db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 1, 2, 0)')
      // Gone: a block no longer in the index, a tag nobody carries or names.
      save.run(GONE)
      save.run('tag:vanished')
      // Kept: a node in the graph, a live tag, and a live block that is
      // simply off the graph now (no edge, no tag).
      save.run(ANA)
      save.run('tag:person')
      save.run(ROLE)
      settleGraph(ctx.db)
      const kept = ctx.db.prepare('SELECT node_id FROM graph_node_positions ORDER BY node_id').pluck().all()
      expect(kept).toEqual([ANA, ROLE, 'tag:person'].sort())
    })
  })

  // V2: the folder keeps a copy of the layout, in whole pixels, by group
  // since EA14d's part 5; the prune's trim reaches it with the next write.
  it('trims the folder’s copy of the layout too', () => {
    withCtx(SOURCE, (ctx, dir) => {
      // The places' groups, their texts made here (EA14d, part 5).
      const copies = new WorkspaceCopies(ctx.db, dir, undefined, heard => new PlacesCopy(ctx.db, dir, placesHere(() => ctx.db), heard))
      copies.install()
      const GONE = 'fa000000-0000-4000-a000-0000000000ff'
      writeGraphPositions(ctx, [
        [GONE, 1.2, 2],
        [ANA, 3, 4.6],
      ])
      copies.flushPlacesNow()
      const groups = join(dir, '.aleph', 'graph-places')
      const copy = () =>
        Object.assign({}, ...readdirSync(groups).map(name => JSON.parse(readFileSync(join(groups, name), 'utf8')) as Record<string, unknown>)) as unknown
      expect(copy()).toEqual({ [ANA]: [3, 5], [GONE]: [1, 2] })
      settleGraph(ctx.db)
      copies.flushPlacesNow()
      expect(copy()).toEqual({ [ANA]: [3, 5] })
      copies.close()
    })
  })

  // Your word, 2026-10-16: "Show in Graph" on a plain row opened a graph
  // that has no node for it. The menu offers it only for a block the graph
  // draws, and a tag's own block focuses its tag's node.
  it('lists the blocks the graph draws, a carried tag by its node, and no other', () => {
    const PLAIN = 'fa000000-0000-4000-a000-000000000010'
    const source = SOURCE.replace(
      `*** Met on`,
      `*** a plain row\n${drawer(PLAIN)}*** Met on`,
    ).replace(`** Properties`, `*** unused\n** Properties`)
    withCtx(source, ctx => {
      const { nodeOf } = getGraphMembership(ctx, ctx.db.prepare('SELECT id FROM blocks').pluck().all() as string[])
      const tagBlock = (name: string) =>
        ctx.db.prepare("SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = '00000000-0000-0000-0000-000000000004' AND b.content = ?").pluck().get(name) as string
      // Every block node of the graph, by its own id, and nothing more.
      const blockNodes = readGraph(ctx).nodes.filter(n => n.kind === 'block').map(n => n.id).sort()
      expect(Object.entries(nodeOf).filter(([id, node]) => id === node).map(([id]) => id).sort()).toEqual(blockNodes)
      expect(nodeOf[ANA]).toBe(ANA)
      expect(nodeOf[DAY]).toBe(DAY)
      // A tag's block, while some block carries it.
      expect(nodeOf[tagBlock('person')]).toBe('tag:person')
      expect(nodeOf[tagBlock('unused')]).toBeNull()
      // In no graph: a plain row, the configuration, the anchors.
      for (const id of [PLAIN, FIELDS, ROLE, '00000000-0000-0000-0000-000000000008']) expect(nodeOf[id]).toBeNull()
    })
  })

  // E16 (docs/efficiency-audit.md): a block's membership is read from its
  // own tags and links, where every read projected the whole graph. Each
  // kind of edge the graph keeps or leaves out, and each block read alone,
  // against the nodes the graph draws.
  it("reads each block's membership alone as the graph draws it, by every kind of edge", () => {
    const n = (k: number) => `fb000000-0000-4000-a000-${String(k).padStart(12, '0')}`
    const PERSON = n(30)
    const OLD = n(31)
    const SATURDAY = n(32)
    const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** Rui knows [[id:${ANA}][Ana]]
${drawer(RUI)}*** Met on [[id:${DAY}][Friday, 25 September]]
${drawer(n(1))}*** A row with a partner
${drawer(n(2), `:partner: [[id:${n(3)}][Bea]]\n`)}*** Bea
${drawer(n(3))}*** A row on a date
${drawer(n(4), ':quando: 2026-09-25\n')}*** A plain row
${drawer(n(5))}*** [[id:${n(7)}][Carla]]
${drawer(n(6))}*** Carla
${drawer(n(7))}*** [[id:${n(9)}][Dora]]  :person:
${drawer(n(8))}*** Dora
${drawer(n(9))}*** 
${drawer(n(10), ':KIND: code\n')}#+begin_src
see [[id:${n(11)}][Eva]]
#+end_src
*** Eva
${drawer(n(11))}*** A holder
${drawer(n(12))}**** [[ref:${n(13)}][Fia]]
*** Fia
${drawer(n(13))}*** Links to one in the trash [[id:${n(15)}][Gus]]
${drawer(n(14))}*** Gus
${drawer(n(15))}*** Ivo, who links to himself [[id:${n(16)}][Ivo]]
${drawer(n(16))}*** An old thing  :old:
${drawer(n(17))}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-25 Friday
${drawer(DAY)}***** 2026-09-26 Saturday
${drawer(SATURDAY)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
${drawer(PERSON)}**** Fields
${drawer(FIELDS, ':KIND: fields\n')}***** [[ref:${ROLE}][role]]
*** old
${drawer(OLD)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** role
${drawer(ROLE, ':TYPE: free\n:MULTI: false\n')}*** partner
${drawer(n(20), ':TYPE: node\n:MULTI: false\n')}*** quando
${drawer(n(21), ':TYPE: date\n:MULTI: false\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`
    withCtx(source, ctx => {
      trashBlock(ctx, n(15))
      trashBlock(ctx, n(17))
      const drawn = new Set(readGraph(ctx).nodes.map(node => node.id))
      const blocks = ctx.db.prepare('SELECT id, content FROM blocks').all() as Array<{ id: string; content: string }>
      const tagBlocks = new Set(
        ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all('00000000-0000-0000-0000-000000000004') as string[],
      )
      const expected = (id: string, content: string): string | null =>
        drawn.has(id) ? id : tagBlocks.has(id) && drawn.has(`tag:${content}`) ? `tag:${content}` : null
      for (const { id, content } of blocks) {
        expect(getGraphMembership(ctx, [id]).nodeOf[id], content).toBe(expected(id, content))
      }
      // Asked together, the same.
      const together = getGraphMembership(ctx, blocks.map(b => b.id)).nodeOf
      for (const { id, content } of blocks) expect(together[id]).toBe(expected(id, content))
      // Each rule had a block to decide: a tag, a link either way, a field's
      // value either way, a date value and its day, a reference placement
      // either way, a tagged pill and its target.
      for (const id of [ANA, RUI, n(1), DAY, n(2), n(3), n(4), n(8), n(9), n(12), n(13)]) expect(together[id]).toBe(id)
      // And none: a plain row, an untagged pill and its target, a code
      // block's link and its target, a link to the trash, a link to itself,
      // the trashed, a day nothing falls on, a tag carried only from the trash.
      for (const id of [n(5), n(6), n(7), n(10), n(11), n(14), n(15), n(16), n(17), SATURDAY, OLD]) expect(together[id]).toBeNull()
      expect(together[PERSON]).toBe('tag:person')
    })
  })
})

// docs/plans/graph-values.md: a value that lives only in its field draws no
// node, and its links are drawn from its row; a fixed field's option is drawn
// as any value is, an untagged block (backlog #2139).
describe("the graph's field values", () => {
  const PERSON = 'fd000000-0000-4000-a000-000000000001'
  const FILM = 'fd000000-0000-4000-a000-000000000002'
  const ITEM = 'fd000000-0000-4000-a000-000000000003'
  const MEETING = 'fd000000-0000-4000-a000-000000000004'
  const FRIDAY = 'fd000000-0000-4000-a000-000000000005'
  const OPTIONS = 'fd000000-0000-4000-a000-000000000006'
  const TODO = 'fd000000-0000-4000-a000-000000000007'
  const GROUP = 'fd000000-0000-4000-a000-000000000008'
  const LATER = 'fd000000-0000-4000-a000-000000000009'
  const def = (id: number) => `fd000000-0000-4000-a000-0000000001${String(id).padStart(2, '0')}`
  const VALUES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(PERSON)}*** In the Mood for Love  :film:
${drawer(FILM, `:director: Directed by [[id:${PERSON}][Ana]]\n`)}*** Fix the thing  :task:
${drawer(ITEM, `:commit: 4539f4ee\n:status: [[id:${TODO}][Todo]]\n`)}*** Lunch  :meeting:
${drawer(MEETING, ':hora: <2026-09-25 Fri 13:00>\n')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-25 Friday
${drawer(FRIDAY)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** meeting
**** Fields
${drawer(def(5), ':KIND: fields\n')}***** [[ref:${def(3)}][hora]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** director
${drawer(def(1), ':TYPE: free\n')}*** commit
${drawer(def(2), ':TYPE: free\n')}*** hora
${drawer(def(3), ':TYPE: date\n')}*** status
${drawer(def(4), ':TYPE: free\n:VALUES: fixed\n')}**** Options
${drawer(OPTIONS, ':KIND: options\n')}***** Todo
${drawer(TODO)}***** Grouped
${drawer(GROUP)}****** Later
${drawer(LATER)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

  /** The value block a row's field names. */
  const valueOf = (ctx: Ctx, holder: string, key: string) =>
    ctx.db
      .prepare('SELECT bpv.ref_block_id FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id WHERE bp.block_id = ? AND bp.key = ?')
      .pluck()
      .get(holder, key) as string

  it("draws a value's links from its row, and no node for the value", () => {
    withCtx(VALUES, ctx => {
      const { nodes, edges } = readGraph(ctx)
      const ids = nodes.map(n => n.id)
      const commit = valueOf(ctx, ITEM, 'commit')
      const director = valueOf(ctx, FILM, 'director')
      const hora = valueOf(ctx, MEETING, 'hora')
      expect(commit).toBeTruthy()
      expect(director).toBeTruthy()
      expect(hora).toBeTruthy()
      expect(ids).not.toContain(commit)
      expect(ids).not.toContain(director)
      expect(ids).not.toContain(hora)
      // "Directed by Ana" draws the film's line to Ana; the meeting keeps its day.
      expect(edges).toContainEqual({ source: FILM, target: PERSON, kind: 'link' })
      expect(edges).toContainEqual({ source: MEETING, target: FRIDAY, kind: 'link' })
      expect(edges.some(e => [commit, director, hora].includes(e.source) || [commit, director, hora].includes(e.target))).toBe(false)
      expect(getGraphMembership(ctx, [commit, director]).nodeOf).toEqual({ [commit]: null, [director]: null })
    })
  })

  it("lands a link to a value on its row, and draws the value once it has a place", () => {
    withCtx(VALUES, ctx => {
      const commit = valueOf(ctx, ITEM, 'commit')
      createBlock(ctx, `See [[id:${commit}][4539f4ee]]`, null, HOME_ID, 'z0')
      const linker = ctx.db.prepare('SELECT id FROM blocks WHERE content LIKE ?').pluck().get('See %') as string
      settleGraph(ctx.db)
      expect(readGraph(ctx).edges).toContainEqual({ source: linker, target: ITEM, kind: 'link' })
      // Given a place, the value is a node of its own: the row's line,
      // and the link's, reach it.
      createPlacement(ctx, commit, HOME_ID, 'z1')
      settleGraph(ctx.db)
      const { nodes, edges } = readGraph(ctx)
      expect(nodes.map(n => n.id)).toContain(commit)
      expect(edges).toContainEqual({ source: ITEM, target: commit, kind: 'link' })
      expect(edges).toContainEqual({ source: linker, target: commit, kind: 'link' })
      expect(edges).not.toContainEqual({ source: linker, target: ITEM, kind: 'link' })
    })
  })

  it("draws a fixed field's options as any value: untagged blocks, to two levels", () => {
    withCtx(VALUES, ctx => {
      // The kind the kept graph gives each node, by id.
      const kindOf = (id: string) => ctx.db.prepare('SELECT kind FROM graph_nodes WHERE id = ?').pluck().get(id) as number | undefined
      const { nodes, edges } = readGraph(ctx)
      expect(nodes.find(n => n.id === TODO)).toMatchObject({ kind: 'block', tag: null })
      expect(kindOf(TODO)).toBe(GRAPH_NODE_BLOCK)
      expect(edges).toContainEqual({ source: ITEM, target: TODO, kind: 'link' })
      // A row naming the group's option, and the group itself as a link's end.
      createBlock(ctx, `Soon: [[id:${LATER}][Later]] in [[id:${GROUP}][Grouped]]`, null, HOME_ID, 'z0')
      settleGraph(ctx.db)
      expect(kindOf(LATER)).toBe(GRAPH_NODE_BLOCK)
      expect(kindOf(GROUP)).toBe(GRAPH_NODE_BLOCK)
      // Tagged, an option is a tagged row, as any value is.
      addTag(ctx, TODO, 'person')
      settleGraph(ctx.db)
      expect(readGraph(ctx).nodes.find(n => n.id === TODO)).toMatchObject({ kind: 'block', tag: 'person' })
    })
  })

  it('gives a node an older build kept as an option the kind of any block, at the first settle after migration v73', () => {
    withCtx(VALUES, ctx => {
      const kindOf = (id: string) => ctx.db.prepare('SELECT kind FROM graph_nodes WHERE id = ?').pluck().get(id) as number | undefined
      // Kind 4 was the option's own, before backlog #2139.
      ctx.db.prepare('UPDATE graph_nodes SET kind = 4 WHERE id = ?').run(TODO)
      v73(ctx.db)
      settleGraph(ctx.db)
      expect(kindOf(TODO)).toBe(GRAPH_NODE_BLOCK)
      expect(ctx.db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'graph_pending_option_*'").pluck().all()).toEqual([])
    })
  })
})

// docs/plans/network-1-people.md, 1b.3: a node someone else shared that the
// person hasn't placed is in no file, so the Graph leaves it out with every
// block of it and every line touching one, and draws it again once placed.
describe('a node someone else shared (docs/plans/network-1-people.md, 1b.3)', () => {
  const TRIP = 'fa000000-0000-4000-a000-0000000000a1'
  const FERRY = 'fa000000-0000-4000-a000-0000000000a2'
  const ASK = 'fa000000-0000-4000-a000-0000000000a3'
  const IDEAS = 'fa000000-0000-4000-a000-0000000000a4'
  const PACKING = 'fa000000-0000-4000-a000-0000000000a5'
  const TENT = 'fa000000-0000-4000-a000-0000000000a6'
  const SHARED_SOURCE = SOURCE.replace(
    '*** Met on',
    `*** Trip plan  :trip:\n${drawer(TRIP)}**** Book the ferry with [[id:${ANA}][Ana]]\n${drawer(FERRY)}**** Ask about [[id:${TRIP}][Trip plan]]\n${drawer(ASK)}*** Met on`,
  )
  /** The room of a node someone else shared: the owner's key is invented. */
  const ROOM: SharedRoom = { room: 'c1'.repeat(32), relay: 'wss://relay.example', openedAt: '2026-12-30T09:00:00.000Z', owner: 'b1'.repeat(32), theirs: true, stay: 1 }
  const ROOM2: SharedRoom = { ...ROOM, room: 'c2'.repeat(32) }
  const homePlace = (ctx: Ctx, id: string) =>
    ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, HOME_ID) as string
  /** The node as it arrives from someone else: its room says so, and the person's outline holds it nowhere. */
  const theirs = (ctx: Ctx) => {
    moveHomeToShared(ctx, TRIP, ROOM)
    removePlacement(ctx, homePlace(ctx, TRIP))
  }
  const OF_IT = [TRIP, FERRY, ASK, 'tag:trip']
  /** What the graph a window reads holds of the node, its rows and its tag, and whether it still draws the person's own nodes. */
  const ofIt = (ctx: Ctx) => {
    const { nodes, edges } = readGraph(ctx)
    const ids = nodes.map(n => n.id)
    return {
      nodes: OF_IT.filter(id => ids.includes(id)),
      edges: edges.filter(e => OF_IT.includes(e.source) || OF_IT.includes(e.target)).map(e => `${e.kind} ${e.source} ${e.target}`),
      theirsToo: [ANA, RUI, 'tag:person'].every(id => ids.includes(id)),
    }
  }
  /** None of the node, its rows and its tag, nor a line touching one. */
  const OUT = { nodes: [], edges: [], theirsToo: true }
  /** All of them, with the line into the node, the line out of a row of it and the node's tag. */
  const DRAWN = {
    nodes: OF_IT,
    edges: expect.arrayContaining([`link ${ASK} ${TRIP}`, `link ${FERRY} ${ANA}`, `supertag ${TRIP} tag:trip`]) as unknown,
    theirsToo: true,
  }

  it('leaves out a node someone else shared that the person hasn’t placed, its rows, its tag where only it carries one, and every line touching them; draws them once placed; leaves them out when the place goes', () => {
    withCtx(SHARED_SOURCE, ctx => {
      expect(ofIt(ctx)).toEqual(DRAWN)
      theirs(ctx)
      expect(ofIt(ctx)).toEqual(OUT)
      pinBlock(ctx, TRIP)
      expect(ofIt(ctx)).toEqual(OUT)
      createPlacement(ctx, TRIP, HOME_ID, 'zz')
      expect(ofIt(ctx)).toEqual(DRAWN)
      removePlacement(ctx, homePlace(ctx, TRIP))
      expect(ofIt(ctx)).toEqual(OUT)
    })
  })

  it('follows whose the node is when only its room changes', () => {
    withCtx(SHARED_SOURCE, ctx => {
      theirs(ctx)
      expect(ofIt(ctx)).toEqual(OUT)
      setSharedRoom(ctx.db, TRIP, { ...ROOM, theirs: false })
      expect(ofIt(ctx)).toEqual(DRAWN)
      setSharedRoom(ctx.db, TRIP, ROOM)
      expect(ofIt(ctx)).toEqual(OUT)
    })
  })

  it('leaves out a node placed under a row that goes to the Trash, and draws it when the row comes back', () => {
    withCtx(SHARED_SOURCE, ctx => {
      theirs(ctx)
      expect(ofIt(ctx)).toEqual(OUT)
      createBlock(ctx, 'Ideas for the summer', null, HOME_ID, 'zz', { id: IDEAS })
      createPlacement(ctx, TRIP, IDEAS, 'a0')
      expect(ofIt(ctx)).toEqual(DRAWN)
      // The row holds the node's last place, so the node goes to the Trash with it.
      trashBlock(ctx, IDEAS)
      expect(ofIt(ctx)).toEqual(OUT)
      restoreBlock(ctx, IDEAS)
      expect(ofIt(ctx)).toEqual(DRAWN)
    })
  })

  it('keeps the places a node was given when it is taken out, and draws it there when placed again; a node never drawn keeps none', () => {
    withCtx(SHARED_SOURCE, ctx => {
      const own = (id: string) => ctx.db.prepare('SELECT x, y FROM graph_node_positions WHERE node_id = ?').raw().get(id) as [number, number] | undefined
      moveHomeToShared(ctx, TRIP, ROOM)
      readGraph(ctx)
      writeGraphPositions(ctx, [[TRIP, 120, -40]])
      keepLayout(ctx.db, [[FERRY, 7, 9]])
      removePlacement(ctx, homePlace(ctx, TRIP))
      expect(ofIt(ctx)).toEqual(OUT)
      expect(own(TRIP)).toEqual([120, -40])
      expect(own(FERRY)).toEqual([7, 9])
      createPlacement(ctx, TRIP, HOME_ID, 'zz')
      const { nodes } = readGraph(ctx)
      expect(nodes.find(n => n.id === TRIP)).toMatchObject({ x: 120, y: -40 })
      expect(nodes.find(n => n.id === FERRY)).toMatchObject({ x: 7, y: 9 })
      ctx.db.transaction(() => {
        createBlock(ctx, 'Packing', null, HOME_ID, 'zy', { id: PACKING })
        createBlock(ctx, `Tent, ask [[id:${ANA}][Ana]]`, null, PACKING, 'a0', { id: TENT })
        moveHomeToShared(ctx, PACKING, ROOM2)
        removePlacement(ctx, homePlace(ctx, PACKING))
      })()
      const none = () => {
        const ids = readGraph(ctx).nodes.map(n => n.id)
        expect(ids.filter(id => id === PACKING || id === TENT)).toEqual([])
        expect([own(PACKING), own(TENT)]).toEqual([undefined, undefined])
      }
      none()
      ctx.db.transaction(() => {
        buildGraph(ctx.db)
      })()
      none()
    })
  })
})
