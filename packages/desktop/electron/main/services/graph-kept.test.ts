// EA14b's kept graph (docs/plans/ea14-the-graph-at-a-million.md, §1): after
// a load, after each of the writer's cases, and after each step of a random
// walk over its operations and the graph's own (Date values on days, a field
// retyped, reference placements, mention pills, places saved and cleared, the
// trash emptied), the graph its log keeps equals a projection of the whole
// index, node for node and edge for edge, its chunks equal its rows, and a
// window's copy, opened once and kept by the change sets, equals them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { GRAPH_EDGE_LINK, GRAPH_EDGE_SUPERTAG, GRAPH_EDGE_WORDS, GRAPH_NODE_BLOCK, GRAPH_NODE_DAY, GRAPH_NODE_TAG, GRAPH_NODE_WORDS } from '@aleph/shared'
import { DAY_ROW, HOME, SCENARIOS, SOURCE, STEP, WRITE, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { HeldGraph } from '../../../src/lib/held-graph.js'
import { addPropertyValue, addTag, addTagProperty, createPropertyDefinition, getBlockProperties, getOrCreateDate, removePropertyValue, removeTag, updateBlock, updatePropertyDefinition } from './blocks.js'
import type { Ctx } from './context.js'
import { clearGraphPositions, dayLabel, projectGraph, saveGraphPositions, tagNodeId } from './graph.js'
import { buildGraph, getGraphMembership, graphNames, graphSlots, openGraph, saveGraphPlaces, settleGraph, takeGraphDelta } from './graph-kept.js'
import { createPlacement } from './placements.js'
import { deleteForGood } from './trash-view.js'
import { TrashHeldWatch } from './trash-held.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-graph-kept-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A graph as ids: each node's kind and tag, and each edge. */
interface Shape {
  nodes: Map<string, string>
  edges: Set<string>
}

const KIND = { [GRAPH_NODE_BLOCK]: 'block', [GRAPH_NODE_DAY]: 'day', [GRAPH_NODE_TAG]: 'tag' } as Record<number, string>

/** The graph a projection of the whole index draws. */
function whole(db: Database): Shape {
  const g = projectGraph(db)
  const days = new Set([...g.days].filter(([, heading]) => dayLabel(heading) !== null).map(([id]) => id))
  const nodes = new Map<string, string>()
  for (const id of g.blockNodeIds) nodes.set(id, `${days.has(id) ? 'day' : 'block'} ${g.blockFirstTag.get(id) ?? ''}`)
  for (const tag of g.tagSet) nodes.set(tagNodeId(tag), `tag ${tag}`)
  const edges = new Set([...g.linkEdges.map(([a, b]) => `link ${a} ${b}`), ...g.supertagEdges.map(([a, t]) => `supertag ${a} ${t}`)])
  return { nodes, edges }
}

/** The graph the index keeps, read from its rows. */
function kept(db: Database): Shape {
  const nodes = new Map<string, string>()
  for (const [id, kind, tag] of db
    .prepare('SELECT n.id, n.kind, t.tag FROM graph_nodes n LEFT JOIN graph_tags t ON t.idx = n.tag')
    .raw()
    .all() as Array<[string, number, string | null]>) {
    nodes.set(id, `${KIND[kind]} ${tag ?? ''}`)
  }
  const edges = new Set(
    (
      db
        .prepare('SELECT e.kind, s.id, t.id FROM graph_edges e JOIN graph_nodes s ON s.slot = e.source JOIN graph_nodes t ON t.slot = e.target')
        .raw()
        .all() as Array<[number, string, string]>
    ).map(([kind, s, t]) => `${kind === GRAPH_EDGE_LINK ? 'link' : kind === GRAPH_EDGE_SUPERTAG ? 'supertag' : '?'} ${s} ${t}`),
  )
  return { nodes, edges }
}

/** The rows by slot: each node's record (kind, tag, place) and each edge's. */
function rows(db: Database): { nodes: Map<number, string>; edges: Map<number, string> } {
  const nodes = new Map<number, string>()
  for (const [slot, kind, tag, x, y] of db
    .prepare('SELECT n.slot, n.kind, n.tag, p.x, p.y FROM graph_nodes n LEFT JOIN graph_node_positions p ON p.node_id = n.id')
    .raw()
    .all() as Array<[number, number, number, number | null, number | null]>) {
    nodes.set(slot, `${kind} ${tag} ${x ?? 'NaN'} ${y ?? 'NaN'}`)
  }
  const edges = new Map<number, string>()
  for (const [slot, s, t, kind] of db.prepare('SELECT slot, source, target, kind FROM graph_edges').raw().all() as Array<[number, number, number, number]>) {
    edges.set(slot, `${s} ${t} ${kind}`)
  }
  return { nodes, edges }
}

/** A window's copy, by slot, its empty slots left out. */
function held(graph: HeldGraph): { nodes: Map<number, string>; edges: Map<number, string> } {
  const nodes = new Map<number, string>()
  for (let slot = 0; slot < graph.nodeSlots; slot++) {
    const at = slot * GRAPH_NODE_WORDS
    if (graph.nodes[at] === 0) continue
    const place = (v: number) => (Number.isNaN(v) ? 'NaN' : String(v))
    nodes.set(slot, `${graph.nodes[at]} ${graph.nodes[at + 1]} ${place(graph.places[at + 2]!)} ${place(graph.places[at + 3]!)}`)
  }
  const edges = new Map<number, string>()
  for (let slot = 0; slot < graph.edgeSlots; slot++) {
    const at = slot * GRAPH_EDGE_WORDS
    if (graph.edges[at + 2] === 0) continue
    edges.set(slot, `${graph.edges[at]} ${graph.edges[at + 1]} ${graph.edges[at + 2]}`)
  }
  return { nodes, edges }
}

const sorted = <T>(m: Map<T, string>) => [...m].map(([k, v]) => `${String(k)}: ${v}`).sort()
const shapeOf = (s: Shape) => ({ nodes: sorted(s.nodes), edges: [...s.edges].sort() })

function session() {
  const writer = new OrgWriter(db)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  const changes = new ChangeSets(db)
  changes.install()
  const ctx: Ctx = { db, requestOrgSync: () => trashHeld.settle() }
  let seq = 0
  // The load built the graph whole, which a window opening now holds.
  settleGraph(db)
  takeGraphDelta(db)
  const window = new HeldGraph(openGraph(ctx, seq))
  const reopened = { n: 0 }
  /** Whether an edge reached a day: a link, a Date value. */
  const reached = { day: false }
  // What a session does after a call: its change set drained, the graph's
  // part taken with it, the window applying it.
  const check = (label: string) => {
    changes.drain()
    const delta = takeGraphDelta(db)
    seq++
    if (delta !== null && !window.apply(seq, delta)) {
      reopened.n++
      Object.assign(window, new HeldGraph(openGraph(ctx, seq)))
    }
    expect(shapeOf(kept(db)), `${label}: the kept graph`).toEqual(shapeOf(whole(db)))
    const stored = rows(db)
    expect(sorted(held(new HeldGraph(openGraph(ctx, seq))).nodes), `${label}: the chunks`).toEqual(sorted(stored.nodes))
    if (db.prepare(`SELECT EXISTS (SELECT 1 FROM graph_edges e JOIN graph_nodes t ON t.slot = e.target WHERE t.kind = ${GRAPH_NODE_DAY})`).pluck().get() === 1) {
      reached.day = true
    }
    const copy = held(window)
    expect(sorted(copy.nodes), `${label}: the window's nodes`).toEqual(sorted(stored.nodes))
    expect(sorted(copy.edges), `${label}: the window's edges`).toEqual(sorted(stored.edges))
  }
  return { ctx, check, reopened, reached }
}

describe('the kept graph', () => {
  it('equals a projection of the whole index after a load', () => {
    settleGraph(db)
    const k = kept(db)
    expect(shapeOf(k)).toEqual(shapeOf(whole(db)))
    expect(k.edges.size).toBeGreaterThan(3)
  })

  it('is built whole at the first settle of an index made before it', () => {
    db.prepare('DELETE FROM graph_nodes').run()
    db.prepare('DELETE FROM graph_edges').run()
    db.prepare("INSERT INTO graph_pending (kind, id) VALUES ('all', '')").run()
    settleGraph(db)
    expect(shapeOf(kept(db))).toEqual(shapeOf(whole(db)))
    expect(takeGraphDelta(db)).toEqual({ nodes: [], edges: [], labels: [], tags: [], whole: true })
  })

  for (const [name, run] of SCENARIOS) {
    it(`follows the writes: ${name}`, () => {
      const { ctx, check } = session()
      const steps: string[] = []
      run(ctx, label => steps.push(label))
      check(`after ${steps.join(', ')}`)
    })
  }

  it('names a node by its block or tag, and reads membership from what it keeps', () => {
    const { ctx } = session()
    settleGraph(db)
    const slots = db.prepare('SELECT slot FROM graph_nodes ORDER BY slot').pluck().all() as number[]
    const names = graphNames(ctx, slots)
    const ids = db.prepare('SELECT id FROM graph_nodes ORDER BY slot').pluck().all() as string[]
    expect(names.ids).toEqual(ids)
    expect(names.labels.every(l => typeof l === 'string' && l.length > 0)).toBe(true)
    expect(graphNames(ctx, [999_999]).ids).toEqual([null])
    const nodeOf = getGraphMembership(ctx, ids.filter(id => !id.startsWith('tag:'))).nodeOf
    for (const [id, node] of Object.entries(nodeOf)) expect(node).toBe(id)
  })

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)
  it(`follows a random walk of ${STEPS} steps`, async () => {
    const { ctx, check, reopened, reached } = session()
    const random = seeded(Number(process.env['ALEPH_WALK_SEED'] ?? 0xea14))
    const { ops, at, pick, live } = walkOps(ctx, random)
    // A Date field on every task, its values on days the walk makes.
    const WHEN = createPropertyDefinition(ctx, 'when', 'date', false).id
    addTagProperty(ctx, 'task', WHEN)
    // The days the walk's values fall on, and one value on them from the start.
    for (let day = 1; day <= 5; day++) getOrCreateDate(ctx, 2026, 10, day)
    addPropertyValue(ctx, getBlockProperties(ctx, WRITE).find(p => p.propertyId === WHEN)!, '2026-10-02', null)
    const nodes = () => db.prepare('SELECT id FROM graph_nodes ORDER BY slot').pluck().all() as string[]
    const trashed = () => db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL ORDER BY rowid').pluck().all() as string[]
    ops.push(
      // A Date value: a day, or a range of days.
      () => {
        const rows = getBlockProperties(ctx, pick(live())).filter(p => p.propertyId === WHEN)
        const day = 1 + Math.floor(random() * 5)
        const value = random() < 0.7 ? `2026-10-0${day}` : `2026-10-0${day}/2026-10-0${Math.min(5, day + 2)}`
        if (rows.length > 0) addPropertyValue(ctx, rows[0]!, value, null)
      },
      () => {
        const values = db
          .prepare('SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.property_id = ? ORDER BY v.rowid')
          .pluck()
          .all(WHEN) as string[]
        if (values.length > 0) removePropertyValue(ctx, pick(values))
      },
      // The field retyped, and back: its values reach their days or don't.
      () => updatePropertyDefinition(ctx, WHEN, { type: random() < 0.5 ? 'text' : 'date' }),
      // A reference placement, and a mention pill.
      () => createPlacement(ctx, pick(live()), pick([HOME, ...live()]), `r${String(at.n).padStart(5, '0')}`, true),
      () => updateBlock(ctx, pick(live()), `[[id:${pick(live())}][pill]]`, null),
      // A node's place saved, or every place cleared.
      // Saved twice before a settle, as a drag's save and the layout's at
      // its end: each an upsert, whose conflict clause the log's give way to.
      () => {
        const ids = nodes()
        if (ids.length === 0) return
        const id = pick(ids)
        saveGraphPositions(ctx, [{ nodeId: id, x: at.n, y: -at.n }])
        if (random() < 0.5) saveGraphPositions(ctx, [{ nodeId: id, x: at.n + 1, y: -at.n }])
      },
      () => {
        if (random() < 0.1) clearGraphPositions(ctx)
      },
      // A block gone for good.
      () => {
        const ids = trashed()
        if (ids.length > 0) deleteForGood(ctx, [pick(ids)])
      },
    )
    check('before the walk')
    for (at.n = 0; at.n < STEPS; at.n++) {
      if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
      const op = Math.floor(random() * ops.length)
      try {
        ops[op]!()
      } catch (err) {
        // A refused step writes nothing the graph keeps that it can't
        // settle; the graph's log refusing a write is a bug.
        if (String((err as { message?: unknown }).message ?? '').includes('graph_')) throw err
      }
      check(`step ${at.n} (op ${op})`)
    }
    expect(reopened.n).toBe(0)
    expect(reached.day).toBe(true)
  })

  // A drag's save and the layout's at its end, before any settle: each an
  // upsert, whose conflict clause a trigger's own gives way to. A log row
  // met twice aborted the second save (found 2026-11-09 by the drag's e2e).
  it('takes a place saved twice before a settle, and a text and its tags written twice', () => {
    const { ctx, check } = session()
    const id = db.prepare('SELECT id FROM graph_nodes WHERE id NOT LIKE ? ORDER BY slot LIMIT 1').pluck().get('tag:%') as string
    saveGraphPositions(ctx, [{ nodeId: id, x: 1, y: 2 }])
    saveGraphPositions(ctx, [{ nodeId: id, x: 3, y: 4 }])
    expect(db.prepare('SELECT x, y FROM graph_node_positions WHERE node_id = ?').get(id)).toEqual({ x: 3, y: 4 })
    updateBlock(ctx, id, 'Once', null)
    updateBlock(ctx, id, 'Twice', null)
    check('after two saves and two texts')
  })

  // EA14d, part 3: a window holds the graph by slot, and finds places for
  // slots. A slot let go and given to another node keeps none from a copy
  // that hadn't heard: the place it found was the node before's.
  it('saves a place by slot only where the copy held the node the slot holds now', () => {
    const { ctx } = session()
    const slotOf = (id: string) => db.prepare('SELECT slot FROM graph_nodes WHERE id = ?').pluck().get(id) as number
    const placeOf = (id: string) => db.prepare('SELECT x, y FROM graph_node_positions WHERE node_id = ?').get(id)
    // Each change set the windows hear: what the settles changed, numbered.
    let seq = 0
    const send = () => {
      settleGraph(db)
      takeGraphDelta(db, ++seq)
    }
    addTag(ctx, STEP, 'film')
    send()
    const s = slotOf(STEP)
    expect(graphSlots(ctx, [STEP, 'nothing']).slots).toEqual([s, null])
    expect(saveGraphPlaces(ctx, { seq: 1, slots: [s], x: [10], y: [20] }, 0)).toBe(1)
    expect(placeOf(STEP)).toEqual({ x: 10, y: 20 })
    // A copy older than the change set that gave the slot its node.
    expect(saveGraphPlaces(ctx, { seq: 0, slots: [s], x: [11], y: [21] }, 0)).toBe(0)
    expect(placeOf(STEP)).toEqual({ x: 10, y: 20 })
    // The step leaves the graph, and another node takes its slot.
    removeTag(ctx, STEP, 'film')
    settleGraph(db)
    addTag(ctx, DAY_ROW, 'film')
    settleGraph(db)
    const other = db.prepare('SELECT id FROM graph_nodes WHERE slot = ?').pluck().get(s) as string
    expect(other).toBeDefined()
    expect(other).not.toBe(STEP)
    // Not sent yet, and then sent: a copy that hasn't heard keeps none.
    expect(saveGraphPlaces(ctx, { seq: 1, slots: [s], x: [30], y: [40] }, 0)).toBe(0)
    send()
    expect(saveGraphPlaces(ctx, { seq: 1, slots: [s], x: [30], y: [40] }, 0)).toBe(0)
    expect(placeOf(other)).toBeUndefined()
    expect(saveGraphPlaces(ctx, { seq: 2, slots: [s], x: [30], y: [40] }, 0)).toBe(1)
    expect(placeOf(other)).toEqual({ x: 30, y: 40 })
    // A slot whose node stayed takes a place from any copy that held it,
    // a place saved since included.
    const write = slotOf(WRITE)
    expect(saveGraphPlaces(ctx, { seq: 0, slots: [write], x: [1], y: [2] }, 0)).toBe(1)
    expect(saveGraphPlaces(ctx, { seq: 0, slots: [write], x: [3], y: [4] }, 0)).toBe(1)
    expect(placeOf(WRITE)).toEqual({ x: 3, y: 4 })
    // A copy older than the windows' last read of everything holds none,
    // nor one older than the graph built again.
    expect(saveGraphPlaces(ctx, { seq: 2, slots: [write], x: [5], y: [6] }, 3)).toBe(0)
    buildGraph(db)
    expect(saveGraphPlaces(ctx, { seq: 2, slots: [slotOf(WRITE)], x: [5], y: [6] }, 0)).toBe(0)
    takeGraphDelta(db, ++seq)
    expect(saveGraphPlaces(ctx, { seq: 2, slots: [slotOf(WRITE)], x: [5], y: [6] }, 0)).toBe(0)
    expect(saveGraphPlaces(ctx, { seq: 3, slots: [slotOf(WRITE)], x: [7], y: [8] }, 0)).toBe(1)
    expect(placeOf(WRITE)).toEqual({ x: 7, y: 8 })
  })

  it('builds the same graph again from the same index', () => {
    settleGraph(db)
    const before = shapeOf(kept(db))
    buildGraph(db)
    expect(shapeOf(kept(db))).toEqual(before)
  })
})
