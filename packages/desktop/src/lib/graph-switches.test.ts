// The Graph's switches (lib/graph-switches.ts): what each hides, named in the
// card's order, and the card's state read back from this computer.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRAPH_EDGE_LINK, GRAPH_NODE_BLOCK, GRAPH_NODE_DAY, GRAPH_NODE_TAG } from '@aleph/shared'
import { adjacency, type GraphShape } from './held-graph'
import {
  DEFAULT_SWITCHES,
  hiddenBy,
  fieldToTick,
  hiddenWithLines,
  lineOffOf,
  lineSlotsOf,
  hidingSwitches,
  isMuted,
  loadSwitches,
  SWITCH_ORDER,
  SWITCHES_KEY,
  tagName,
  type Visibility,
  whyHidden,
} from './graph-switches'

// One node of each sort: a tag, a block with a tag of a field's, a block with
// no tag, a day with no tag, a tagged block, a tagged day.
const TAG = 0
const STATUS = 1
const UNTAGGED = 2
const DAY = 3
const TAGGED = 4
const TAGGED_DAY = 5

function shapeOfSorts(): GraphShape {
  const kind = Uint8Array.from([GRAPH_NODE_TAG, GRAPH_NODE_BLOCK, GRAPH_NODE_BLOCK, GRAPH_NODE_DAY, GRAPH_NODE_BLOCK, GRAPH_NODE_DAY])
  const n = kind.length
  const source = new Int32Array(0)
  const target = new Int32Array(0)
  const { degree, firstNeighbour, neighbours } = adjacency(n, source, target)
  return {
    seq: 1,
    slots: Int32Array.from({ length: n }, (_, i) => i),
    indexOf: Int32Array.from({ length: n }, (_, i) => i),
    kind,
    // The tag node is its own tag; the second block carries #status.
    tag: Int32Array.from([0, 1, -1, -1, 0, 1]),
    degree,
    x: new Float64Array(n).fill(Number.NaN),
    y: new Float64Array(n).fill(Number.NaN),
    source,
    target,
    edgeKind: new Uint8Array(0),
    edgeSlots: new Int32Array(0),
    firstNeighbour,
    neighbours,
    tags: ['recipe', 'status'],
  }
}

const ALL_ON: Visibility = { showTags: true, showUntagged: true, showDays: true }
const ALL_OFF: Visibility = { showTags: false, showUntagged: false, showDays: false }

describe('hidingSwitches', () => {
  const shape = shapeOfSorts()

  it('names each switch that hides a node, by its name on the card', () => {
    expect(hidingSwitches(shape, TAG, ALL_OFF)).toEqual(['Show tags'])
    expect(hidingSwitches(shape, STATUS, ALL_OFF)).toEqual([])
    expect(hidingSwitches(shape, UNTAGGED, ALL_OFF)).toEqual(['Show untagged'])
    expect(hidingSwitches(shape, TAGGED_DAY, ALL_OFF)).toEqual(['Show days'])
    expect(hidingSwitches(shape, TAGGED, ALL_OFF)).toEqual([])
  })

  it("lists two switches in the card's order", () => {
    // A day with no tag is untagged too.
    expect(hidingSwitches(shape, DAY, ALL_OFF)).toEqual(['Show untagged', 'Show days'])
    expect(SWITCH_ORDER).toEqual(['Show tags', 'Show untagged', 'Show days', 'Show properties'])
  })

  it('names one switch alone when only it is off', () => {
    expect(hidingSwitches(shape, DAY, { ...ALL_ON, showDays: false })).toEqual(['Show days'])
    expect(hidingSwitches(shape, DAY, { ...ALL_ON, showUntagged: false })).toEqual(['Show untagged'])
    expect(hidingSwitches(shape, TAG, { ...ALL_ON, showUntagged: false })).toEqual([])
  })

  it('names none with every switch on', () => {
    for (let i = 0; i < shape.slots.length; i++) expect(hidingSwitches(shape, i, ALL_ON)).toEqual([])
  })
})

describe('hiddenBy', () => {
  const shape = shapeOfSorts()

  it('hides a node exactly when a switch names it, in every setting of the three', () => {
    for (let bits = 0; bits < 8; bits++) {
      const v: Visibility = {
        showTags: (bits & 1) !== 0,
        showUntagged: (bits & 2) !== 0,
        showDays: (bits & 4) !== 0,
      }
      for (let i = 0; i < shape.slots.length; i++) {
        const names = hidingSwitches(shape, i, v)
        expect(hiddenBy(shape, i, v)).toBe(names.length > 0)
        expect(names).toEqual(SWITCH_ORDER.filter((name) => names.includes(name)))
      }
    }
  })
})

describe('hiddenWithLines', () => {
  // A Status field's lines: three rows pick the option Done; one of them also
  // links to Doing in its text, and so does the tagged row; a day and the tag
  // node hang off the rows; Waiting is picked by none.
  const ROW_A = 0
  const ROW_B = 1
  const TAGGED_ROW = 2
  const DONE = 3
  const DOING = 4
  const A_DAY = 5
  const A_TAG = 6
  const WAITING = 7
  const kind = Uint8Array.from([
    GRAPH_NODE_BLOCK,
    GRAPH_NODE_BLOCK,
    GRAPH_NODE_BLOCK,
    GRAPH_NODE_BLOCK,
    GRAPH_NODE_BLOCK,
    GRAPH_NODE_DAY,
    GRAPH_NODE_TAG,
    GRAPH_NODE_BLOCK,
  ])
  const tag = Int32Array.from([-1, -1, 0, -1, -1, -1, 0, -1])
  // Edges: 0 A–Done, 1 B–Done, 2 tagged–Done, 3 A–Doing, 4 tagged–Doing, 5 A–day, 6 tagged–tag.
  const source = Int32Array.from([ROW_A, ROW_B, TAGGED_ROW, ROW_A, TAGGED_ROW, ROW_A, TAGGED_ROW])
  const target = Int32Array.from([DONE, DONE, DONE, DOING, DOING, A_DAY, A_TAG])
  const n = kind.length
  const m = source.length
  const { degree, firstNeighbour, neighbours } = adjacency(n, source, target)
  const shape: GraphShape = {
    seq: 1,
    slots: Int32Array.from({ length: n }, (_, i) => i),
    indexOf: Int32Array.from({ length: n }, (_, i) => i),
    kind,
    tag,
    degree,
    x: new Float64Array(n).fill(Number.NaN),
    y: new Float64Array(n).fill(Number.NaN),
    source,
    target,
    edgeKind: new Uint8Array(m).fill(GRAPH_EDGE_LINK),
    edgeSlots: Int32Array.from({ length: m }, (_, e) => e),
    firstNeighbour,
    neighbours,
    tags: ['task'],
  }
  const off = (...edges: number[]) => Uint8Array.from({ length: m }, (_, e) => (edges.includes(e) ? 1 : 0))
  const hidden = (lineOff: Uint8Array) => [...hiddenWithLines(shape, lineOff)].flatMap((h, i) => (h === 1 ? [i] : []))

  it('hides nothing while every line shows', () => {
    expect(hidden(off())).toEqual([])
  })

  it('hides an untagged block whose lines are all left out, and keeps one a line still joins', () => {
    // The Status lines off: Done's three go. Doing keeps the text links, so it stays.
    expect(hidden(off(0, 1, 2))).toEqual([ROW_B, DONE])
    // Row A keeps its link to Doing and its day.
    expect(hidden(off(0, 1, 2, 3))).toEqual([ROW_B, DONE])
  })

  it('never hides a tagged block, a day or a tag, and leaves a block with no line alone', () => {
    expect(hidden(off(0, 1, 2, 3, 4, 5, 6))).toEqual([ROW_A, ROW_B, DONE, DOING])
    expect(hidden(off(0, 1, 2, 3, 4, 5, 6))).not.toContain(WAITING)
  })
})

describe('lineOffOf and lineSlotsOf', () => {
  // Two lines by index, at slots 7 and 3: a row to Done, the row to its tag.
  const source = Int32Array.from([0, 0])
  const target = Int32Array.from([1, 2])
  const { degree, firstNeighbour, neighbours } = adjacency(3, source, target)
  const shape: GraphShape = {
    seq: 1,
    slots: Int32Array.from([0, 1, 2]),
    indexOf: Int32Array.from([0, 1, 2]),
    kind: Uint8Array.from([GRAPH_NODE_BLOCK, GRAPH_NODE_BLOCK, GRAPH_NODE_TAG]),
    tag: Int32Array.from([0, -1, 0]),
    degree,
    x: new Float64Array(3).fill(Number.NaN),
    y: new Float64Array(3).fill(Number.NaN),
    source,
    target,
    edgeKind: Uint8Array.from([GRAPH_EDGE_LINK, GRAPH_EDGE_LINK]),
    edgeSlots: Int32Array.from([7, 3]),
    firstNeighbour,
    neighbours,
    tags: ['task'],
  }

  it("marks each edge by index whose slot the card leaves out, and lists a node's line slots", () => {
    expect([...lineOffOf(shape, new Set([3]))]).toEqual([0, 1])
    expect([...lineOffOf(shape, new Set())]).toEqual([0, 0])
    expect(lineSlotsOf(shape, 0)).toEqual([7, 3])
    expect(lineSlotsOf(shape, 1)).toEqual([7])
  })
})

describe('whyHidden', () => {
  it('names the switches off, then the one property unticked, or its or their properties', () => {
    expect(whyHidden(['Show untagged'], [], 1)).toBe('Show untagged is off')
    expect(whyHidden(['Show properties'], [], 1)).toBe('Show properties is off')
    expect(whyHidden([], ['Status'], 1)).toBe('Status is unticked')
    expect(whyHidden([], ['Owner', 'Status'], 1)).toBe('its properties are unticked')
    expect(whyHidden([], ['Owner', 'Status'], 3)).toBe('their properties are unticked')
    expect(whyHidden(['Show tags', 'Show days'], ['Status'], 2)).toBe('Show tags and Show days are off, and Status is unticked')
  })
})

describe('fieldToTick', () => {
  const line = (linked: boolean, ...fields: Array<[string, string]>) => ({
    fields: fields.map(([id, name]) => ({ id, name, inverse: null, from: 0 as const })),
    linked,
  })
  const STATUS: [string, string] = ['s', 'Status']
  const OWNER: [string, string] = ['o', 'Owner']

  it('ticks the property on most of the lines, the first by name on a tie', () => {
    expect(fieldToTick([line(false, STATUS), line(false, OWNER), line(false, OWNER)], new Set(['s', 'o']))).toBe('o')
    expect(fieldToTick([line(false, STATUS), line(false, OWNER)], new Set(['s', 'o']))).toBe('o')
  })

  it('ticks nothing when a line shows already, or no line has a property', () => {
    expect(fieldToTick([line(false, STATUS), line(false, OWNER)], new Set(['s']))).toBeNull()
    expect(fieldToTick([line(true, STATUS)], new Set(['s']))).toBeNull()
    expect(fieldToTick([undefined], new Set(['s']))).toBeNull()
  })
})

describe('isMuted and tagName', () => {
  const shape = shapeOfSorts()

  it('mutes a block or a day with no tag, never a tag', () => {
    expect([TAG, STATUS, UNTAGGED, DAY, TAGGED, TAGGED_DAY].map((i) => isMuted(shape, i))).toEqual([false, false, true, true, false, false])
  })

  it("names a node's tag, null for none", () => {
    expect(tagName(shape, TAG)).toBe('recipe')
    expect(tagName(shape, STATUS)).toBe('status')
    expect(tagName(shape, UNTAGGED)).toBeNull()
  })
})

describe('loadSwitches', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('gives the defaults with nothing kept', () => {
    expect(loadSwitches()).toEqual(DEFAULT_SWITCHES)
  })

  it('gives the defaults for a value that is no JSON', () => {
    localStorage.setItem(SWITCHES_KEY, '{not json')
    expect(loadSwitches()).toEqual(DEFAULT_SWITCHES)
  })

  it('gives the defaults when the storage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage unavailable')
      },
    })
    expect(loadSwitches()).toEqual(DEFAULT_SWITCHES)
  })

  it('takes the switches a partial object holds, and the defaults for the rest', () => {
    localStorage.setItem(SWITCHES_KEY, JSON.stringify({ showTags: true, showDays: 'no', panelOpen: false, other: true }))
    expect(loadSwitches()).toEqual({ ...DEFAULT_SWITCHES, showTags: true, panelOpen: false })
  })

  it('ignores Show links kept off by an earlier version, and keeps Show properties off', () => {
    localStorage.setItem(SWITCHES_KEY, JSON.stringify({ showLinks: false }))
    expect(loadSwitches()).toEqual(DEFAULT_SWITCHES)
    expect(DEFAULT_SWITCHES.showProperties).toBe(true)
    localStorage.setItem(SWITCHES_KEY, JSON.stringify({ showProperties: false }))
    expect(loadSwitches().showProperties).toBe(false)
  })

  it('hands out a copy, so a change leaves the defaults alone', () => {
    const switches = loadSwitches()
    switches.showTags = !DEFAULT_SWITCHES.showTags
    expect(loadSwitches().showTags).toBe(DEFAULT_SWITCHES.showTags)
  })
})
