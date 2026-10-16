// Walks read from the log (TR3, docs/plans/trails.md), against an index and
// a log the way the app writes them: a node's Came by and its threshold, the
// count of walks, a making gone, the day's walks, a kept walk and a
// discarded one.
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { openWalksDb } from '../db/walks/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Preferences, PreferenceStore } from '../preferences.js'
import { createBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { createPlacement, removePlacement } from './placements.js'
import { trashBlock } from './trash.js'
import { createWalkLog } from './walk-log.js'
import { dayWalks, discardWalk, forgetKeptWalk, rememberKeptWalk, walksTo } from './walks.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const id = (n: number) => `wk300000-0000-4000-a000-${String(n).padStart(12, '0')}`
const [A, B, C, D, E] = [1, 2, 3, 4, 5].map(id) as [string, string, string, string, string]
const drawer = (x: string) => `:PROPERTIES:\n:ID: ${x}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}${[A, B, C, D, E].map((x, i) => `*** Node ${'ABCDE'[i]}\n${drawer(x)}`).join('')}`

const S = 1000
const MIN = 60 * S

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tr3-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  // Yesterday at noon: every event is in the log's 14 days, none is ahead of
  // now, and a test's walks, a few hours at most, stay on one day. Two
  // hours before now crossed midnight in a run between 00:00 and 02:30.
  const noon = new Date()
  noon.setDate(noon.getDate() - 1)
  noon.setHours(12, 0, 0, 0)
  let t = noon.getTime()
  let prefs: Preferences = { recordWalks: true, keymap: {}, previewSites: {}, previewReadAhead: true }
  const preferences: PreferenceStore = { get: () => prefs, set: p => { prefs = { ...prefs, ...p } } }
  const walks = createWalkLog(openWalksDb(dir), { preferences, now: () => t })
  const ctx: Ctx = { db, requestOrgSync: () => {}, walks }
  const start = new Date(t)
  const w = {
    ctx,
    day: [start.getFullYear(), start.getMonth() + 1, start.getDate()] as const,
    wait(ms: number) {
      t += ms
      return w
    },
    view(block: string) {
      walks.report({ kind: 'view', at: t, via: 'hoist', block })
      return w
    },
    read(blocks: string[]) {
      for (const b of blocks) w.view(b).wait(25 * S)
      return w
    },
    /** No input for `ms`, read as the app samples it: idle so long, then input. */
    idle(ms: number) {
      t += ms
      walks.idleSample(ms / 1000)
      walks.idleSample(0)
      return w
    },
    /** A row written on `parent`, logged as the dispatcher logs it. */
    write(parent: string, text = 'A thought') {
      const args = { content: text, blockType: null, parentId: parent, position: generateKeyBetween(null, null) }
      const logged = walks.beforeCall(db, 'create_block', args)
      const made = createBlock(ctx, text, null, parent, args.position)
      logged?.(made)
      return made.block.id
    },
  }
  return w
}

const blocks = (walk: { steps: Array<{ block: string }> }) => walk.steps.map(s => s.block)

describe('Came by', () => {
  it('lists the walk to a page written on, and to the row written', () => {
    const w = setup().read([A, B, C]).view(D).wait(5 * S)
    const row = w.write(D)
    w.wait(5 * S).view(E).wait(25 * S)
    const toD = walksTo(w.ctx, D)
    expect(toD).toHaveLength(1)
    expect(blocks(toD[0]!)).toEqual([A, B, C, D])
    expect(toD[0]!.end).toBe(D)
    expect(toD[0]!.steps.every(s => s.row.block.id === s.block)).toBe(true)
    expect(blocks(walksTo(w.ctx, row)[0]!)).toEqual([A, B, C, D, row])
    // Passed through and written on nothing.
    expect(walksTo(w.ctx, B)).toEqual([])
  })

  it('needs 3 stops before the node', () => {
    const w = setup().read([A, B]).view(C)
    w.write(C)
    expect(walksTo(w.ctx, C)).toEqual([])
  })

  it('counts each walk, newest first', () => {
    const w = setup().read([A, B, C]).view(D)
    w.write(D)
    w.wait(5 * S).idle(31 * MIN).read([E, B, C]).view(D)
    w.write(D, 'Another thought')
    const toD = walksTo(w.ctx, D)
    expect(toD.map(blocks)).toEqual([[E, B, C, D], [A, B, C, D]])
  })

  it('drops a walk whose only making is gone, or was never written', () => {
    const w = setup().read([A, B, C]).view(D)
    const row = w.write(D)
    w.write(D, '')
    trashBlock(w.ctx, row)
    expect(walksTo(w.ctx, D)).toEqual([])
  })
})

describe('the day', () => {
  it("lists the day's walks, marked when they made something", () => {
    const w = setup().read([A, B, C]).idle(31 * MIN).read([B, C, D]).view(E)
    w.write(E)
    const walks = dayWalks(w.ctx, ...w.day)
    expect(walks.map(x => [blocks(x), x.made, x.end])).toEqual([
      [[B, C, D, E], true, E],
      [[A, B, C], false, C],
    ])
  })

  it('lists nothing on another day', () => {
    const w = setup().read([A, B, C])
    const [y, m, d] = w.day
    expect(dayWalks(w.ctx, y, m, d + 1)).toEqual([])
  })
})

describe('a kept walk', () => {
  function kept() {
    const w = setup().read([A, B, C]).view(D)
    w.write(D)
    const walk = walksTo(w.ctx, D)[0]!
    const trail = createBlock(w.ctx, 'Why step 3 loses people', null, HOME, generateKeyBetween('a9', null)).block.id
    const stop = createPlacement(w.ctx, D, trail, generateKeyBetween(null, null))
    rememberKeptWalk(w.ctx, { key: walk.key, end: D, trailId: trail })
    return { w, walk, trail, stop }
  }

  it('reads by its trail on Came by, and leaves the day', () => {
    const { w, trail } = kept()
    expect(walksTo(w.ctx, D)[0]!.kept?.block.id).toBe(trail)
    expect(dayWalks(w.ctx, ...w.day)).toEqual([])
  })

  it('shows no more once no trail holds the node: trashed, or the node taken out', () => {
    const trashed = kept()
    trashBlock(trashed.w.ctx, trashed.trail)
    expect(walksTo(trashed.w.ctx, D)).toEqual([])
    const out = kept()
    removePlacement(out.w.ctx, out.stop.id)
    expect(walksTo(out.w.ctx, D)).toEqual([])
  })

  it('is offered again when Keep is undone, and reads by the latest trail kept again', () => {
    const { w, walk, trail } = kept()
    trashBlock(w.ctx, trail)
    forgetKeptWalk(w.ctx, trail)
    expect(walksTo(w.ctx, D)[0]!.kept).toBeNull()
    expect(dayWalks(w.ctx, ...w.day)).toHaveLength(1)
    const again = createBlock(w.ctx, 'Why D', null, HOME, generateKeyBetween('a9V', null)).block.id
    createPlacement(w.ctx, D, again, generateKeyBetween(null, null))
    rememberKeptWalk(w.ctx, { key: walk.key, end: D, trailId: again })
    expect(walksTo(w.ctx, D)[0]!.kept?.block.id).toBe(again)
  })
})

describe('a discarded walk', () => {
  it('leaves the day and every Came by, and comes back undone', () => {
    const w = setup().read([A, B, C]).view(D)
    const row = w.write(D)
    const walk = walksTo(w.ctx, D)[0]!
    discardWalk(w.ctx, walk.key, true)
    expect(walksTo(w.ctx, D)).toEqual([])
    expect(walksTo(w.ctx, row)).toEqual([])
    expect(dayWalks(w.ctx, ...w.day)).toEqual([])
    discardWalk(w.ctx, walk.key, false)
    expect(walksTo(w.ctx, D)).toHaveLength(1)
    expect(dayWalks(w.ctx, ...w.day)).toHaveLength(1)
  })

  it('keeps a trail kept from it', () => {
    const w = setup().read([A, B, C]).view(D)
    w.write(D)
    const walk = walksTo(w.ctx, D)[0]!
    const trail = createBlock(w.ctx, 'Kept', null, HOME, generateKeyBetween('a9', null)).block.id
    createPlacement(w.ctx, D, trail, generateKeyBetween(null, null))
    rememberKeptWalk(w.ctx, { key: walk.key, end: D, trailId: trail })
    discardWalk(w.ctx, walk.key, true)
    expect(walksTo(w.ctx, D)[0]!.kept?.block.id).toBe(trail)
  })
})
