import { useContext } from 'react'
import { fireEvent, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_FIRST_WINDOW, type BlockWithPlacement } from '@aleph/shared'
import { RowScopeContext } from '../contexts/RowsModelContext.js'
import type { OutlineItemProps } from './outline-item/row-shared'
import { RemoteRows } from './RemoteRows.js'

// What is under another person's node (docs/plans/network-2-links.md, section
// 8): the properties table and the rows of its own page, read by the node's id,
// with a press for the rows past the first ones. What a row of theirs lets a
// person do is the decoration's (`lib/decoration.test.ts`), and what the
// author's words become is the index's (`remote/node-index.test.ts`).

const NODE = 'remote:garden.example/a/walks'
const row = (n: number): BlockWithPlacement => ({
  block: { id: `${NODE}/${String(n)}`, content: `Walk ${String(n)}`, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `place-${String(n)}`, blockId: `${NODE}/${String(n)}`, parentId: NODE, position: 'a0', createdAt: 0, isReference: false },
  placementCount: 1,
  referenceCount: 0,
})

const list = { items: [] as BlockWithPlacement[], held: [] as BlockWithPlacement[], loading: false, want: vi.fn() }
const read: string[] = []
vi.mock('../hooks/useChildren.js', () => ({
  useChildren: (id: string) => {
    read.push(id)
    return list
  },
}))
const StubTable = ({ blockId }: { blockId: string }) => <div data-table={blockId} />

function StubRow({ item, ancestorIds, onHoist }: OutlineItemProps) {
  return (
    <button
      className="stub-row"
      data-stop={!useContext(RowScopeContext).hidden}
      onClick={() => {
        onHoist(item.block.id, ancestorIds)
      }}
    >
      {item.block.content}
    </button>
  )
}

const onHoist = vi.fn()
const draw = (properties = true) =>
  render(
    <RemoteRows
      node={NODE}
      item={{ ...row(0), block: { ...row(0).block, id: 'reader-row' } }}
      parentBlockId="reader-parent"
      ancestorIds={['reader-parent']}
      onHoist={onHoist}
      Properties={properties ? StubTable : null}
      Row={StubRow}
    />,
  )

beforeEach(() => {
  vi.clearAllMocks()
  read.length = 0
  list.held = Array.from({ length: 60 }, (_, n) => row(n))
  list.items = list.held.slice(0, 50)
})

describe('what is under another person’s node', () => {
  it('is its page’s properties table and rows, read by its id', () => {
    const { container } = draw()
    expect(new Set(read)).toEqual(new Set([NODE]))
    expect(container.querySelector('[data-table]')?.getAttribute('data-table')).toBe(NODE)
    const rows = [...container.querySelectorAll<HTMLElement>('.stub-row')]
    expect(rows.map((r) => r.textContent)).toEqual(list.items.map((r) => r.block.content))
  })

  it('leaves the table out where the reader’s row shows no properties, as in the sidebar', () => {
    expect(draw(false).container.querySelector('[data-table]')).toBeNull()
  })

  it('takes no stop of the arrows, and opens a row by the path the reader gave the node', () => {
    const { container } = draw()
    const first = container.querySelector<HTMLElement>('.stub-row')
    expect(first?.dataset.stop).toBe('false')
    first?.click()
    expect(onHoist).toHaveBeenCalledWith(`${NODE}/0`, ['reader-parent', NODE])
  })

  it('shows the rows past the first ones at a press', () => {
    const { getByRole } = draw()
    fireEvent.click(getByRole('button', { name: /^Show 10 more$/ }))
    expect(list.want).toHaveBeenCalledWith(50, 50 + LIST_FIRST_WINDOW - 1, expect.anything())
  })
})
