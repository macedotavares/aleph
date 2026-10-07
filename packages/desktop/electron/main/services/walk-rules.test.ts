// The walk rules (TR3, docs/plans/trails.md), each on a hand-written log:
// where walks break, which views are steps, dwell and its pauses, peeks,
// revisits, what counts as an action and as a making, the walk to a node and
// its threshold, and the day's walks.
import { describe, expect, it } from 'vitest'
import type { WalkEventKind } from '@aleph/shared'
import {
  WALK_RULES,
  compressWalk,
  onTheDay,
  splitWalks,
  walkEnds,
  walkTo,
  withRules,
  type LoggedEvent,
  type WalkFacts,
} from './walk-rules.js'

const S = 1000
const MIN = 60 * S

/** A log written by hand: a clock, and the page on screen, as the log stamps it. */
function writer() {
  const events: LoggedEvent[] = []
  let t = 1_800_000_000_000
  let page: string | null = null
  const push = (kind: WalkEventKind, block: string | null, detail: Record<string, unknown> | null) => {
    events.push({ id: events.length + 1, at: t, kind, block, page, detail })
  }
  const w = {
    events,
    wait(ms: number) {
      t += ms
      return w
    },
    open() {
      push('open', null, null)
      return w
    },
    close() {
      push('close', null, null)
      return w
    },
    view(block: string, detail: Record<string, unknown> = { via: 'hoist' }) {
      page = block
      push('view', block, detail)
      return w
    },
    peek(block: string, open: boolean) {
      push('peek', block, { host: page, open })
      return w
    },
    act(channel: string, block: string | null, detail: Record<string, unknown> = {}) {
      push('action', block, { channel, ...detail })
      return w
    },
    /** A row that held the caret from `ms` ago until now, written as it ends. */
    row(block: string, ms: number) {
      events.push({ id: events.length + 1, at: t - ms, kind: 'row', block, page, detail: { ms, placement: null } })
      events.sort((a, b) => a.at - b.at || a.id - b.id)
      return w
    },
    idle(ms: number) {
      push('idle', null, { ms })
      t += ms
      return w
    },
    window(focused: boolean) {
      push('window', null, { focused })
      return w
    },
    system(what: string) {
      push('system', null, { what })
      return w
    },
    /** Read A, B, C… for `dwell` each. */
    read(blocks: string[], dwell = 25 * S) {
      for (const b of blocks) w.view(b).wait(dwell)
      return w
    },
  }
  return w
}

function facts(opts: { never?: string[]; gone?: string[]; empty?: string[] } = {}): WalkFacts {
  const never = new Set(['day', 'home', ...(opts.never ?? [])])
  const gone = new Set(opts.gone ?? [])
  const empty = new Set(opts.empty ?? [])
  return {
    neverStep: id => never.has(id),
    live: id => !gone.has(id),
    stands: id => !gone.has(id) && !empty.has(id),
  }
}

/** The one walk in a log, closed as a quit closes it. */
function only(w: ReturnType<typeof writer>, f = facts()) {
  const walks = splitWalks(w.close().events, WALK_RULES)
  expect(walks).toHaveLength(1)
  const walk = compressWalk(walks[0]!.events, WALK_RULES, f)
  expect(walk).not.toBeNull()
  return walk!
}

const stops = (w: { steps: Array<{ block: string; stop: boolean }> }) => w.steps.filter(s => s.stop).map(s => s.block)
const dropped = (w: { steps: Array<{ block: string; stop: boolean }> }) => w.steps.filter(s => !s.stop).map(s => s.block)

describe('breaks', () => {
  it('splits at the workspace opening and closing', () => {
    const w = writer().open().read(['A']).close().open().read(['B'])
    const walks = splitWalks(w.events, WALK_RULES)
    expect(walks.map(x => x.closed)).toEqual([true, false])
    expect(walks.map(x => x.events[0]!.kind)).toEqual(['open', 'open'])
  })

  it('splits after 30 minutes without input, and not after 29', () => {
    const w = writer().read(['A']).idle(29 * MIN).read(['B']).idle(31 * MIN).read(['C'])
    expect(splitWalks(w.events, WALK_RULES).map(x => x.events.filter(e => e.kind === 'view').map(e => e.block))).toEqual([['A', 'B'], ['C']])
  })

  it('reads typing folded into one action to its last repeat', () => {
    const w = writer().view('A')
    w.act('update_block', 'r1', { n: 80 })
    w.events.at(-1)!.detail!['last'] = w.events.at(-1)!.at + 40 * MIN
    w.wait(41 * MIN).view('B')
    expect(splitWalks(w.events, WALK_RULES)).toHaveLength(1)
  })

  it('splits at a long time away: the window left, or the screen locked', () => {
    const away = writer().read(['A']).window(false).wait(2 * 60 * MIN).window(true).read(['B'])
    expect(splitWalks(away.events, WALK_RULES)).toHaveLength(2)
    const locked = writer().read(['A']).system('lock').wait(45 * MIN).system('unlock').read(['B'])
    expect(splitWalks(locked.events, WALK_RULES)).toHaveLength(2)
  })

  it('splits where recording was off', () => {
    const w = writer().read(['A']).system('recording-off').wait(5 * MIN).system('recording-on').read(['B'])
    expect(splitWalks(w.events, WALK_RULES)).toHaveLength(2)
  })

  it('keys a walk by its first event', () => {
    const w = writer().read(['A']).idle(40 * MIN).read(['B'])
    const second = splitWalks(w.events, WALK_RULES)[1]!
    expect(compressWalk(second.events, WALK_RULES, facts())!.key).toBe(second.events[0]!.id)
  })
})

describe('steps and stops', () => {
  it('takes no step on a section, a day, or the graph', () => {
    const w = writer().read(['home', 'A', 'day']).view('B', { via: 'graph', section: 'graph' }).wait(30 * S).read(['C'])
    expect(only(w).steps.map(s => s.block)).toEqual(['A', 'C'])
  })

  it('keeps a step after 20 s of focus, and drops a glance', () => {
    const w = writer().read(['A'], 25 * S).read(['B'], 5 * S).read(['C'], 21 * S)
    const walk = only(w)
    expect(stops(walk)).toEqual(['A', 'C'])
    expect(dropped(walk)).toEqual(['B'])
  })

  it('counts no idle stretch, and no time away, as dwell', () => {
    const idle = writer().view('A').wait(5 * S).idle(30 * S).wait(5 * S).view('B').wait(25 * S)
    expect(dropped(only(idle))).toEqual(['A'])
    const away = writer().view('A').wait(5 * S).window(false).wait(60 * S).window(true).wait(5 * S).view('B').wait(25 * S)
    expect(dropped(only(away))).toEqual(['A'])
  })

  it('keeps a step written on, however short', () => {
    const w = writer().view('A').wait(2 * S).act('update_block', 'A').wait(1 * S).view('B').wait(25 * S)
    expect(stops(only(w))).toEqual(['A', 'B'])
  })

  it('keeps a node visited again once, at its first visit, with both visits', () => {
    const w = writer().view('A').wait(12 * S).view('B').wait(2 * S).view('A').wait(12 * S).view('C').wait(25 * S)
    const walk = only(w)
    expect(walk.steps.map(s => s.block)).toEqual(['A', 'B', 'C'])
    expect(stops(walk)).toEqual(['A', 'C'])
  })

  it('takes a peek as a step, with its dwell while open and the writes into it', () => {
    const w = writer().view('A').wait(2 * S).peek('P', true).wait(25 * S).peek('P', false).wait(2 * S)
      .peek('Q', true).wait(1 * S).act('create_block', 'q1', { parent: 'Q', made: ['q1'] }).peek('Q', false).wait(2 * S)
    const walk = only(w)
    expect(walk.steps.map(s => s.block)).toEqual(['A', 'P', 'Q'])
    expect(stops(walk)).toEqual(['P', 'Q'])
  })

  it("leaves out an undo's writes and a save that only relabels links", () => {
    const w = writer().view('A').wait(2 * S)
      .act('create_block', 'a1', { made: ['a1'], step: 'undo' })
      .act('update_block', 'A', { labels: true })
      .wait(2 * S).view('B').wait(25 * S)
    const walk = only(w)
    expect(dropped(walk)).toEqual(['A'])
    expect(walk.endings).toEqual([])
  })

  it('counts a text save that lands on the next page for the page it was typed on', () => {
    const w = writer().view('A').wait(5 * S).row('a1', 5 * S).view('B').act('update_block', 'a1').wait(25 * S)
    const walk = only(w)
    expect(stops(walk)).toEqual(['A', 'B'])
    expect(walk.steps[0]!.actions).toBe(1)
  })

  it('takes no step for a node gone since', () => {
    const w = writer().read(['A', 'B'])
    expect(only(w, facts({ gone: ['A'] })).steps.map(s => s.block)).toEqual(['B'])
  })
})

describe('makings', () => {
  it('reads a row written and a link made as endings on their page', () => {
    const w = writer().view('A').act('create_block', 'a1', { parent: 'A', made: ['a1'] })
      .view('B').act('update_block', 'b0', { linked: ['X'] })
      .view('C').act('create_placement', 'X', { parent: 'C' })
      .view('D').act('add_property_value', 'D', { property: 'p', ref: 'Y' })
      .view('E').act('link_unlinked_mention', 'e0', { to: 'Z' })
    const walk = only(w)
    expect(walk.endings.map(e => [walk.steps[e.step!]!.block, e.made, e.linked])).toEqual([
      ['A', ['a1'], false],
      ['B', [], true],
      ['C', [], true],
      ['D', [], true],
      ['E', [], true],
    ])
  })

  it('makes nothing with a text save that adds no link, a value naming no node, or a row emptied or gone', () => {
    const w = writer().view('A').act('update_block', 'a0').act('add_property_value', 'A', { property: 'p', ref: null })
      .act('create_block', 'empty', { made: ['empty'] }).act('create_block', 'gone', { made: ['gone'] })
    expect(only(w, facts({ empty: ['empty'], gone: ['gone'] })).endings).toEqual([])
  })

  it('reads a row written on a day as an ending with no step', () => {
    const w = writer().read(['A', 'B', 'C']).view('day').act('create_block', 'n1', { parent: 'day', made: ['n1'] })
    const walk = only(w)
    expect(walk.endings).toEqual([{ at: walk.endings[0]!.at, step: null, made: ['n1'], linked: false }])
  })
})

describe('the walk to a node', () => {
  // A → B → C → D (a row on D) → E → F → G (a row on G): your example.
  function example() {
    const w = writer().read(['A', 'B', 'C']).view('D').act('create_block', 'd1', { parent: 'D', made: ['d1'] }).wait(25 * S)
      .read(['E', 'F']).view('G').act('create_block', 'g1', { parent: 'G', made: ['g1'] }).wait(25 * S)
    return only(w)
  }

  it('runs from the walk\'s start to the node, for every making', () => {
    const walk = example()
    expect(walkTo(walk, 'D', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'D'])
    expect(walkTo(walk, 'G', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
  })

  it('ends at a node made, after the page it was made on', () => {
    expect(walkTo(example(), 'd1', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'D', 'd1'])
  })

  it('needs 3 stops before the node', () => {
    const w = writer().read(['A', 'B']).view('C').act('create_block', 'c1', { made: ['c1'] })
    const walk = only(w)
    expect(walkTo(walk, 'C', WALK_RULES)).toBeNull()
    expect(walkTo(walk, 'c1', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'c1'])
    expect(walkTo(walk, 'C', withRules({ stopsBefore: 2 }))).not.toBeNull()
  })

  it('counts dropped steps toward nothing, and shows them in place', () => {
    const w = writer().read(['A']).read(['x'], 2 * S).read(['B', 'C']).view('D').act('create_block', 'd1', { made: ['d1'] })
    expect(walkTo(only(w), 'D', WALK_RULES)!.map(s => [s.block, s.stop])).toEqual([
      ['A', true], ['x', false], ['B', true], ['C', true], ['D', true],
    ])
  })

  it('puts a page written on at a later visit last', () => {
    const w = writer().read(['D', 'A', 'B', 'C']).view('D').act('create_block', 'd1', { made: ['d1'] })
    expect(walkTo(only(w), 'D', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('reaches a node made on a day from the stops before it', () => {
    const w = writer().read(['A', 'B', 'C']).view('day').act('create_block', 'n1', { made: ['n1'] })
    expect(walkTo(only(w), 'n1', WALK_RULES)!.map(s => s.block)).toEqual(['A', 'B', 'C', 'n1'])
  })

  it('names every node a walk reaches', () => {
    expect(walkEnds(example(), WALK_RULES).sort()).toEqual(['D', 'G', 'd1', 'g1'])
  })
})

describe('the day', () => {
  it('lists a walk of 3 stops or more', () => {
    expect(onTheDay(only(writer().read(['A', 'B', 'C'])), WALK_RULES)).toBe(true)
    expect(onTheDay(only(writer().read(['A', 'B']).read(['C'], 2 * S)), WALK_RULES)).toBe(false)
  })
})
