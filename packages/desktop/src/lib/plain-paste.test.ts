import { describe, expect, it } from 'vitest'
import { present, ROWS_CLIPBOARD_VERSION, type BlockWithPlacement, type RowsClipboardPayload } from '@aleph/shared'
import { copiedNode, pastedNodes, rememberCopied } from './plain-paste.js'

const payload = (org: string, more: Partial<RowsClipboardPayload> = {}): RowsClipboardPayload =>
  ({ version: ROWS_CLIPBOARD_VERSION, workspace: 'here', mode: 'copy', org, rows: [], placements: [], ...more })

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-26 Mon 09:00]\n:END:\n`

describe('a paste the window builds', () => {
  it('reads an indented outline as rows, a box and rows under them kept, each marked pasted', () => {
    const pasted = { links: {}, origin: 'pasted' }
    expect(pastedNodes(null, '- one\n  - [ ] two\n- three', false)).toEqual([
      { content: 'one', note: '', task: null, closedAt: null, ...pasted, children: [{ content: 'two', note: '', task: 'todo', closedAt: null, ...pasted, children: [] }] },
      { content: 'three', note: '', task: null, closedAt: null, ...pasted, children: [] },
    ])
  })

  it('keeps a formula in a sentence on every line it is pasted in (backlog #1570)', () => {
    const nodes = pastedNodes(null, '- first {=1+2} apples\n  - second {=2*5} pears\nthird {=3+4}', false)
    expect(nodes?.map((n) => [n.content, n.children.map((c) => c.content)])).toEqual([
      ['first {=1+2} apples', ['second {=2*5} pears']],
      ['third {=3+4}', []],
    ])
  })

  it('keeps where each of your own rows came from, and marks none of them pasted', () => {
    rememberCopied(payload(''))
    const org = `* Alpha\n${drawer('00000000-0000-0000-0000-0000000000a1').replace(':END:', ':ORIGIN: phone, edited\n:END:')}** Beta\n${drawer('00000000-0000-0000-0000-0000000000b1')}`
    const nodes = pastedNodes(JSON.stringify(payload(org)), 'Alpha', false)
    expect(nodes?.map((n) => [n.origin, n.children.map((c) => c.origin)])).toEqual([['phone, edited', [undefined]]])
  })

  it('takes a copy of this workspace’s own rows, their IDs left to fresh ones', () => {
    rememberCopied(payload(''))
    const org = `* Alpha\n${drawer('00000000-0000-0000-0000-0000000000a1')}Its note.\n** TODO Beta\n${drawer('00000000-0000-0000-0000-0000000000b1')}`
    const nodes = pastedNodes(JSON.stringify(payload(org)), 'Alpha', false)
    expect(nodes?.map((n) => [n.content, n.note, n.children.map((c) => [c.content, c.task])])).toEqual([['Alpha', 'Its note.', [['Beta', 'todo']]]])
  })

  it('leaves a cut, another workspace’s rows, clones, tags and links to the main process', () => {
    rememberCopied(payload(''))
    const org = `* Alpha\n${drawer('00000000-0000-0000-0000-0000000000a1')}`
    expect(pastedNodes(JSON.stringify(payload(org, { mode: 'cut' })), '', false)).toBeNull()
    expect(pastedNodes(JSON.stringify(payload(org, { workspace: 'there' })), '', false)).toBeNull()
    expect(pastedNodes(JSON.stringify(payload(org)), '', true)).toBeNull()
    expect(pastedNodes(JSON.stringify(payload(`* Alpha  :idea:\n${drawer('00000000-0000-0000-0000-0000000000a1')}`)), '', false)).toBeNull()
    expect(pastedNodes(null, 'see [[id:00000000-0000-0000-0000-0000000000a1][A]]', false)).toBeNull()
    // Org text from elsewhere whose heading carries an ID a load would keep.
    expect(pastedNodes(null, `* Alpha\n${drawer('00000000-0000-0000-0000-0000000000a1')}`, false)).toBeNull()
  })
})

function row(id: string, more: Partial<BlockWithPlacement> = {}, children = 0): BlockWithPlacement {
  return {
    block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
    placement: { id: `p-${id}`, blockId: id, parentId: 'home', position: 'a0', createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    tags: [],
    facts: { places: 1, fields: 'none', children, tasks: { done: 0, total: 0 }, links: {} },
    ...more,
  }
}

describe('a Duplicate the window builds', () => {
  it('copies a row and the rows it holds', () => {
    const lists = new Map([['a', [row('a1')]]])
    expect(copiedNode(row('a', {}, 1), (id) => lists.get(id))).toEqual({
      content: 'a',
      note: '',
      task: null,
      closedAt: null,
      links: {},
      children: [{ content: 'a1', note: '', task: null, closedAt: null, links: {}, children: [] }],
    })
  })

  it('leaves unread rows, a clone under it, dates and fields to the main process', () => {
    expect(copiedNode(row('a', {}, 1), () => undefined)).toBeNull()
    const lists = new Map([['a', [row('a1', { isClone: true, placementCount: 2 })]]])
    expect(copiedNode(row('a', {}, 1), (id) => lists.get(id))).toBeNull()
    const dated = row('a')
    expect(copiedNode({ ...dated, facts: { ...present(dated.facts), dated: true } }, () => [])).toBeNull()
    expect(copiedNode({ ...dated, facts: { ...present(dated.facts), fields: 'held' } }, () => [])).toBeNull()
  })
})
