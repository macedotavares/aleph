// What Tab and Shift+Tab make at the key where a list has a view (#2153): the
// move by the file's places, the rows held where the key put them, and the
// lists the window lands it in. How it lands is walked against the main
// process's reads in electron/main/services/list-held.test.ts.

import { NO_VIEW, type BlockView, type BlockWithPlacement, type KeyEdit } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { shiftTabAtKey, shiftTabSelectionAtKey, tabAtKey, tabSelectionAtKey } from './moved-rows.js'

const VIEW: BlockView = { ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: false }, groupPropertyId: 'status' }

function row(id: string, parentId: string, position: string, more: { rank?: number; view?: BlockView; children?: number } = {}): BlockWithPlacement {
  return {
    block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0, ...(more.view === undefined ? {} : { view: more.view }) },
    placement: { id: `p-${id}`, blockId: id, parentId, position, createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    facts: { children: more.children ?? 0, fields: 'none', links: {}, places: 1, tasks: { done: 0, total: 0 } },
    ...(more.rank === undefined ? {} : { view: { rank: more.rank, group: null, sorted: true } }),
  }
}

// The file holds pear, apple, medlar; the view shows apple, medlar, pear.
const fruit = row('fruit', 'home', 'a0', { view: VIEW, children: 3 })
const [apple, medlar, pear] = [
  row('apple', 'fruit', 'a1', { rank: 0, children: 2 }),
  row('medlar', 'fruit', 'a2', { rank: 1 }),
  row('pear', 'fruit', 'a0', { rank: 2 }),
]
const shown = [apple, medlar, pear]
const [seed, core] = [row('seed', 'apple', 'a0'), row('core', 'apple', 'a1')]
const [yam, leek] = [row('yam', 'home', 'a1'), row('leek', 'home', 'a2')]
const lists = new Map([
  ['home', [fruit, yam, leek]],
  ['fruit', shown],
  ['apple', [seed, core]],
])
const held = (key: string) => lists.get(key)
const none = () => []
const positions = (made: KeyEdit | null) => (made?.edit.ops ?? []).flatMap((op) => (op.kind === 'move' ? [op.to.position] : []))

describe('Tab and Shift+Tab where a list has a view', () => {
  it('Shift+Tab goes right after the old parent in the file, and is held there', () => {
    const made = shiftTabAtKey(seed, apple, { outer: shown, empties: false, unwrap: undefined, ahead: undefined, hidden: none })
    expect(made?.edit.ops).toMatchObject([{ kind: 'move', blockId: 'seed', to: { parentId: 'fruit' } }])
    expect(positions(made).every((p) => p > 'a1' && p < 'a2')).toBe(true)
    expect(made?.hold).toEqual([{ list: 'fruit', ids: ['seed'], beside: { after: 'apple' } }])
    expect(made?.lists.get('fruit')).toBe(shown)
  })

  it('Tab goes last in the file, past rows the window knows by their positions alone, held at the end of a list with its view', () => {
    const made = tabAtKey(yam, fruit, { own: shown, wrapper: undefined, ahead: undefined, hidden: (key) => (key === 'fruit' ? ['a5'] : []) })
    expect(positions(made)[0]?.localeCompare('a5')).toBe(1)
    expect(made?.hold).toEqual([{ list: 'fruit', ids: ['yam'], beside: { end: 'last' }, view: VIEW }])
    expect(made?.lists.get('fruit')).toBe(shown)
    // Its rows not read: the main process's way.
    expect(tabAtKey(yam, fruit, { own: undefined, wrapper: undefined, ahead: undefined, hidden: none })).toBeNull()
  })

  it('takes the list read ahead with the move made, where there is one', () => {
    const op = {
      kind: 'move' as const,
      blockId: 'yam',
      placementId: 'p-yam',
      from: { parentId: 'home', position: 'a1' },
      to: { parentId: 'fruit', position: 'a3' },
    }
    const ahead = { op, rows: [...shown, yam] }
    const made = tabAtKey(yam, fruit, { own: undefined, wrapper: undefined, ahead, hidden: none })
    expect(made?.overrides?.get('fruit')).toBe(ahead.rows)
    expect(made?.hold[0]).toMatchObject({ list: 'fruit', ids: ['yam'] })
    // Moved since: not that move.
    expect(tabAtKey({ ...yam, placement: { ...yam.placement, position: 'a9' } }, fruit, { own: undefined, wrapper: undefined, ahead, hidden: none })).toBeNull()
  })

  it('a selection goes as one run, in its order', () => {
    const into = tabSelectionAtKey([yam, leek], new Set(['p-yam', 'p-leek']), held, none)
    expect(into?.hold).toEqual([{ list: 'fruit', ids: ['yam', 'leek'], beside: { end: 'last' }, view: VIEW }])
    expect(into?.open).toEqual(['p-fruit', 'p-fruit'])
    const parents = new Map([seed, core].map((r) => [r.placement.id, apple]))
    const out = shiftTabSelectionAtKey([seed, core], parents, new Set(), held, none)
    expect(out?.hold).toEqual([{ list: 'fruit', ids: ['seed', 'core'], beside: { after: 'apple' } }])
    const at = positions(out)
    expect([...at].sort()).toEqual(at)
    expect(at.every((p) => p > 'a1' && p < 'a2')).toBe(true)
  })

  it('a selection’s Tab in a grouped list goes under the row above in its group, and nowhere at a group’s top', () => {
    const inGroup = (id: string, position: string, rank: number, key: string) => ({
      ...row(id, 'home', position),
      view: { rank, sorted: false, group: { key, label: key, nodeId: null } },
    })
    // The file holds fig, date, plum, lime; the view shows fig and plum as to do, date and lime as done.
    const [fig, date, plum, lime] = [
      inGroup('fig', 'a0', 0, 'todo'),
      inGroup('date', 'a1', 2, 'done'),
      inGroup('plum', 'a2', 1, 'todo'),
      inGroup('lime', 'a3', 3, 'done'),
    ]
    const grouped = (key: string) => (key === 'home' ? [fig, date, plum, lime] : [])
    const into = tabSelectionAtKey([plum, lime], new Set(['p-plum', 'p-lime']), grouped, none)
    expect(into?.edit.ops).toMatchObject([
      { blockId: 'plum', to: { parentId: 'fig' } },
      { blockId: 'lime', to: { parentId: 'date' } },
    ])
    expect(tabSelectionAtKey([date, lime], new Set(['p-date', 'p-lime']), grouped, none)).toBeNull()
  })
})
