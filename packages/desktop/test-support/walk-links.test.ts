// The walk's reading of what a gesture means (S1 of the test audit): each
// gesture's ops, put right and put wrong, against the lists before it.

import { describe, expect, it } from 'vitest'
import type { BlockWithPlacement, MoveOp, OutlineEdit } from '@aleph/shared'
import { meaningApart } from './walk-links.js'

const row = (id: string, parentId: string, position: string) =>
  ({ block: { id, content: id }, placement: { id: `p-${id}`, blockId: id, parentId, position } }) as unknown as BlockWithPlacement
const move = (id: string, parentId: string, position: string): MoveOp => ({
  kind: 'move',
  placementId: `p-${id}`,
  blockId: id,
  from: { parentId: 'home', position: 'a9' },
  to: { parentId, position },
})
const edit = (...ops: OutlineEdit['ops']): OutlineEdit => ({ ops })
const create = (parentId: string, position: string): OutlineEdit['ops'][number] => ({
  kind: 'create',
  blockId: 'new',
  placementId: 'p-new',
  parentId,
  position,
  content: '',
  at: 1,
  task: null,
})

describe('what a gesture means, read from the lists before it', () => {
  const kids = [row('k1', 'above', 'a0'), row('k2', 'above', 'a1')]
  const me = row('me', 'home', 'a1')

  it('Tab puts the row last under the row above', () => {
    const meant = { gesture: 'tab' as const, row: me, into: 'above', intoRows: kids }
    expect(meaningApart(meant, edit(move('me', 'above', 'a2')))).toBe('')
    expect(meaningApart(meant, edit(move('me', 'above', 'a05')))).toMatch(/not last under the row above/)
    expect(meaningApart(meant, edit(move('me', 'elsewhere', 'a2')))).toMatch(/not the row above/)
    expect(meaningApart({ ...meant, intoRows: null }, edit(move('me', 'above', 'a05')))).toBe('')
  })

  it('Shift+Tab puts the row right after its parent, under the grandparent', () => {
    const parent = row('parent', 'home', 'a1')
    const grand = [row('before', 'home', 'a0'), parent, row('after', 'home', 'a2')]
    const meant = { gesture: 'shift-tab' as const, row: row('me', 'parent', 'a0'), parentRow: parent, grandRows: grand }
    expect(meaningApart(meant, edit(move('me', 'home', 'a15')))).toBe('')
    expect(meaningApart(meant, edit(move('me', 'home', 'a05')))).toMatch(/not right after its parent/)
    expect(meaningApart(meant, edit(move('me', 'home', 'a3')))).toMatch(/not right after its parent/)
    expect(meaningApart(meant, edit(move('me', 'parent', 'a15')))).toMatch(/not its grandparent/)
  })

  it('Enter makes the row right after its row, above it, or first among its rows', () => {
    const list = [row('before', 'home', 'a0'), me, row('after', 'home', 'a2')]
    const after = { gesture: 'enter' as const, row: me, list, where: 'after' as const, children: null }
    expect(meaningApart(after, edit(create('home', 'a15')))).toBe('')
    expect(meaningApart(after, edit(create('home', 'a3')))).toMatch(/off its place/)
    expect(meaningApart(after, edit(create('elsewhere', 'a15')))).toMatch(/off its place/)
    const first = { ...after, where: 'first' as const, children: kids }
    const holder = { ...first, row: row('above', 'home', 'a1') }
    expect(meaningApart(holder, edit(create('above', 'Zz')))).toBe('')
    expect(meaningApart(holder, edit(create('above', 'a5')))).toMatch(/not first among the row's rows/)
    const above2 = { ...after, where: 'above' as const }
    expect(meaningApart(above2, edit(create('home', 'a05')))).toBe('')
    expect(meaningApart(above2, edit(create('home', 'a15')))).toMatch(/off its place/)
    expect(meaningApart(after, edit())).toBe('Enter made no row')
  })

  it('a drop puts the rows in order before the row it names, or last', () => {
    const staying = [row('s1', 'target', 'a0'), row('s2', 'target', 'a1')]
    const run = [row('d1', 'home', 'a0'), row('d2', 'home', 'a1')]
    const named = { gesture: 'drop' as const, run, into: 'target', staying, before: 'p-s2' }
    expect(meaningApart(named, edit(move('d1', 'target', 'a05'), move('d2', 'target', 'a07')))).toBe('')
    expect(meaningApart(named, edit(move('d1', 'target', 'a2'), move('d2', 'target', 'a3')))).toMatch(/not in order between/)
    expect(meaningApart(named, edit(move('d1', 'target', 'a07'), move('d2', 'target', 'a05')))).toMatch(/not in order between/)
    expect(meaningApart(named, edit(move('d1', 'home', 'a05'), move('d2', 'target', 'a07')))).toMatch(/not target/)
    const last = { ...named, before: null }
    expect(meaningApart(last, edit(move('d1', 'target', 'a2'), move('d2', 'target', 'a3')))).toBe('')
    expect(meaningApart(last, edit(move('d1', 'target', 'a05'), move('d2', 'target', 'a3')))).toMatch(/not in order between/)
  })

  it('leaves a wrapper case to the walk’s own checks', () => {
    const meant = { gesture: 'tab' as const, row: me, into: 'above', intoRows: kids }
    const reify = { kind: 'reify' as const, placementId: 'p-above', canonicalId: 'c', wrapperId: 'w', content: 'w', at: 1, wasReference: true }
    expect(meaningApart(meant, edit(reify, move('me', 'w', 'a0')))).toBeNull()
  })
})
