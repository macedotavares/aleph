import { describe, expect, it } from 'vitest'
import { FILE_FORMULA_OPTIONS } from './formula/canonical.js'
import { applyOutlineOps, listKey, mergeEdit, splitEdit, type Merge } from './outline-edits.js'
import { formulaEdit, unformulaEdit } from './outline-formula.js'
import { facts, outline, row } from './outline-test-rows.js'
import type { BlockWithPlacement } from './types/block.js'
import { present } from './present'

// The gesture of FX2 (docs/plans/fx2-formula-rows.md, 2.5): `=` alone on an
// empty row makes it a formula, its text and kind as one write; and so does a
// name typed before the `=` (docs/plans/formula-typed-name.md, backlog #1511).

const O = FILE_FORMULA_OPTIONS

const made = { blockId: 'new', placementId: 'p-new', at: 9 }
const empty = (more: Parameters<typeof row>[3] = { facts: facts(0) }): BlockWithPlacement => {
  const r = row('e', 'home', 'a5', more)
  return { ...r, block: { ...r.block, content: '' } }
}
const formula = (content: string): BlockWithPlacement => {
  const r = row('f', 'home', 'a6', { facts: facts(0) })
  return { ...r, block: { ...r.block, content, kind: 'formula' } }
}

describe('= typed alone on an empty row', () => {
  it('writes the text and the kind as one op, the = typed', () => {
    const edit = present(formulaEdit(empty(), '=', O, 7))
    expect(edit.edit.ops).toEqual([{ kind: 'text', blockId: 'e', content: '=', before: '=', at: 7, rowKind: { before: null, after: 'formula' } }])
  })

  it('lands on the lists: the row is a formula holding =, and no content kind', () => {
    const { lists } = outline()
    const e = empty()
    const home = [...present(lists.get('home')), e]
    const out = applyOutlineOps(new Map([...lists, ['home', home]]), present(formulaEdit(e, '=', O, 7)).edit.ops)
    const landed = present(present(out.get('home')).find((r) => r.block.id === 'e'))
    expect(landed.block.kind).toBe('formula')
    expect(landed.block.content).toBe('=')
    expect(landed.block.type).toBeNull()
    expect(landed.block.updatedAt).toBe(7)
  })

  it('leaves to the main process a row with a kind, a box, no facts, a view or a configuration place', () => {
    expect(formulaEdit({ ...empty(), block: { ...empty().block, kind: 'code' } }, '=', O, 7)).toBeNull()
    expect(formulaEdit(empty({ facts: facts(0), task: 'todo' }), '=', O, 7)).toBeNull()
    expect(formulaEdit(empty({}), '=', O, 7)).toBeNull()
    expect(formulaEdit({ ...empty(), view: { rank: 0, group: null, sorted: true } }, '=', O, 7)).toBeNull()
    expect(formulaEdit(empty(), '=', O, 7, { parentKind: null, parentIsTag: false, grandparentIsTag: false })).not.toBeNull()
    const inFields = { ...empty(), placement: { ...empty().placement, parentId: 'fields' } }
    expect(formulaEdit(inFields, '=', O, 7, { parentKind: 'fields', parentIsTag: false, grandparentIsTag: true })).toBeNull()
  })

  it('takes a typed text holding the editor’s zero-width marks', () => {
    expect(formulaEdit(empty(), '\u200b=', O, 7)).not.toBeNull()
  })
})

describe('a name and = typed at the end of a plain row', () => {
  it('writes the text as typed and the kind as one op', () => {
    expect(present(formulaEdit(empty(), 'Rent=', O, 7)).edit.ops).toEqual([
      { kind: 'text', blockId: 'e', content: 'Rent=', before: 'Rent=', at: 7, rowKind: { before: null, after: 'formula' } },
    ])
    expect(present(formulaEdit(empty(), 'Monthly rent =', O, 7)).edit.ops).toEqual([
      { kind: 'text', blockId: 'e', content: 'Monthly rent =', before: 'Monthly rent =', at: 7, rowKind: { before: null, after: 'formula' } },
    ])
  })

  it('lands on the lists as a formula holding the name and =', () => {
    const { lists } = outline()
    const e = empty()
    const out = applyOutlineOps(new Map([...lists, ['home', [...present(lists.get('home')), e]]]), present(formulaEdit(e, 'Rent=', O, 7)).edit.ops)
    const landed = present(present(out.get('home')).find((r) => r.block.id === 'e'))
    expect(landed.block.kind).toBe('formula')
    expect(landed.block.content).toBe('Rent=')
  })

  it('leaves the line text when what comes before its first = is no name', () => {
    expect(formulaEdit(empty(), '2+2=', O, 7)).toBeNull()
    expect(formulaEdit(empty(), '2+2=4', O, 7)).toBeNull()
    expect(formulaEdit(empty(), 'Note: x=5', O, 7)).toBeNull()
    expect(formulaEdit(empty(), 'no equals sign', O, 7)).toBeNull()
  })

  it('makes a formula of a line whose value stands after the = typed into it', () => {
    expect(present(formulaEdit(empty(), 'Rent=800', O, 7)).edit.ops).toEqual([
      { kind: 'text', blockId: 'e', content: 'Rent=800', before: 'Rent=800', at: 7, rowKind: { before: null, after: 'formula' } },
    ])
    expect(formulaEdit(empty(), '=20', O, 7)).not.toBeNull()
  })

  it('takes no name on a task, a row with a kind, no facts, a view or a configuration place', () => {
    expect(formulaEdit(empty({ facts: facts(0), task: 'todo' }), 'Rent=', O, 7)).toBeNull()
    expect(formulaEdit({ ...empty(), block: { ...empty().block, kind: 'code' } }, 'Rent=', O, 7)).toBeNull()
    expect(formulaEdit(empty({}), 'Rent=', O, 7)).toBeNull()
    expect(formulaEdit({ ...empty(), view: { rank: 0, group: null, sorted: true } }, 'Rent=', O, 7)).toBeNull()
    const inFields = { ...empty(), placement: { ...empty().placement, parentId: 'fields' } }
    expect(formulaEdit(inFields, 'Rent=', O, 7, { parentKind: 'fields', parentIsTag: false, grandparentIsTag: true })).toBeNull()
  })
})

describe('Backspace on the = that made a formula', () => {
  it('writes the plain empty row back from = alone, kind and text as one op', () => {
    expect(present(unformulaEdit(formula('='), '=', O, 7)).edit.ops).toEqual([
      { kind: 'text', blockId: 'f', content: '', before: '=', at: 7, rowKind: { before: 'formula', after: null } },
    ])
  })

  it('writes the name back as plain text from a name and =', () => {
    expect(present(unformulaEdit(formula('Rent='), 'Rent=', O, 7)).edit.ops).toEqual([
      { kind: 'text', blockId: 'f', content: 'Rent', before: 'Rent=', at: 7, rowKind: { before: 'formula', after: null } },
    ])
  })

  it('lands as a plain row again', () => {
    const { lists } = outline()
    const f = formula('=')
    const out = applyOutlineOps(new Map([...lists, ['home', [...present(lists.get('home')), f]]]), present(unformulaEdit(f, '=', O, 7)).edit.ops)
    const landed = present(present(out.get('home')).find((r) => r.block.id === 'f'))
    expect(landed.block.kind ?? null).toBeNull()
    expect(landed.block.content).toBe('')
  })

  it('leaves any other row, and a formula with a body, alone', () => {
    expect(unformulaEdit(formula('=1'), '=1', O, 7)).toBeNull()
    expect(unformulaEdit(formula('Rent=8'), 'Rent=8', O, 7)).toBeNull()
    expect(unformulaEdit(empty(), '', O, 7)).toBeNull()
    expect(unformulaEdit({ ...empty(), block: { ...empty().block, content: 'Rent=' } }, 'Rent=', O, 7)).toBeNull()
    const { facts: _held, ...bare } = formula('=')
    expect(unformulaEdit(bare, '=', O, 7)).toBeNull()
  })
})

describe('Enter in a formula', () => {
  const { lists } = outline()
  const f = formula('Yearly =[[Monthly]]*12')
  const list = [...present(lists.get('home')), f]

  it('makes a plain row after it and leaves the formula whole, wherever the caret was', () => {
    const split = present(
      splitEdit({ row: f, list, children: null, head: 'Yearly =', tail: '[[Monthly]]*12', before: f.block.content, where: 'after', made, task: null }),
    )
    expect(split.edit.ops).toHaveLength(1)
    expect(split.edit.ops[0]).toMatchObject({ kind: 'create', content: '', parentId: 'home' })
  })

  it('makes an empty row above when the caret is at the start, the formula keeping its text', () => {
    const split = present(
      splitEdit({ row: f, list, children: null, head: '', tail: f.block.content, before: f.block.content, where: 'above', made, task: null }),
    )
    expect(split.edit.ops.map((o) => o.kind)).toEqual(['create'])
  })

  it('still leaves any other kind to the main process', () => {
    const code = { ...f, block: { ...f.block, kind: 'code' as const } }
    expect(splitEdit({ row: code, list, children: null, head: 'a', tail: '', before: 'a', where: 'after', made, task: null })).toBeNull()
  })
})

describe('Backspace beside a formula', () => {
  const { a } = outline()
  const merge = (into: BlockWithPlacement, away: BlockWithPlacement): Merge => ({
    into,
    away: { ...away, tags: [], propValueRefCount: 0 },
    content: `${into.block.content}${away.block.content}`,
    before: into.block.content,
    note: null,
    awayRows: [],
    intoRows: [],
    at: 9,
  })
  const text = (content: string): BlockWithPlacement => {
    const r = row('t', 'home', 'a7', { facts: facts(0) })
    return { ...r, block: { ...r.block, content } }
  }

  it('rings at the start of a non-empty row below a formula, and at the start of a non-empty formula', () => {
    expect(mergeEdit(merge(formula('=1'), text('two')))).toBe('refused')
    expect(mergeEdit(merge(a, formula('=1')))).toBe('refused')
  })

  it('still lets an empty row go, the main process’s way', () => {
    expect(mergeEdit(merge(formula('=1'), text('')))).toBeNull()
  })

  // Found by e2e/formula-rows.spec.ts: a row just typed in, its list still holding it empty.
  it('reads the leaving row by the text the merge joins, which its list may lag', () => {
    expect(mergeEdit({ ...merge(formula('=1'), text('')), content: '=1two' })).toBe('refused')
  })

  it('keeps the lists key of the row it leaves', () => {
    expect(listKey('home')).toBe('home')
  })
})
