import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEPTH_MOST, remoteRowId, type RemoteReference, type RemoteRow, type RemoteUnder } from '@aleph/shared'
import type { OutlineItemProps } from './outline-item/row-shared'

// The rows under another person's node (docs/plans/n5-remote-nodes.md, step
// 12, 4.6 and 4.10). Each row is the row primitive, drawn from no block in a
// read-only outline: here a stand-in row that shows whether it may be typed
// in and draws the rows under it as the real row does, through `useRowRemote`
// and `RemoteRows`, with no fold in the way. The limits are the reader's own:
// 50 rows and 200 more at each press, 50 levels and a line, and a node listed
// under itself drawn once. Another person's text arrives as characters, so a
// formula in it is text. The bridge is a fake that pages the rows as the main
// process does; module state is fresh in each test.

const KEY = 'c'.repeat(64)
const LIST: RemoteReference = { domain: 'instance.test', author: KEY, id: '019b0000-0000-7000-8000-000000000001' }
const idOf = (n: number) => `019b0000-0000-7000-8000-1${String(n).padStart(11, '0')}`

const row = (id: string, content: string, rows = 0): RemoteRow => ({
  id,
  content,
  note: null,
  task: null,
  tags: [],
  moreTags: 0,
  icon: null,
  rows,
  fields: 0,
})

/** The rows under each node of the author's, by the node's id. */
let under: Map<string, RemoteRow[]>
let pages: Array<{ parent: string; from: number }>

beforeEach(() => {
  vi.resetModules()
  under = new Map()
  pages = []
  vi.stubGlobal('aleph', {
    remoteState: () => Promise.resolve({ on: true, instances: {} }),
    remoteHead: () => Promise.reject(new Error('no head is asked here')),
    remoteUnder: (_reference: RemoteReference, parent: string, from: number): Promise<RemoteUnder> => {
      pages.push({ parent, from })
      const all = under.get(parent) ?? []
      return Promise.resolve({ fields: [], rows: all.slice(from, from + 200), total: all.length, over: 'none' })
    },
    onRemoteChanged: () => () => {},
    onWorkspaceSettingsChanged: () => () => {},
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

async function draw() {
  const { RemoteRows } = await import('./RemoteRows.js')
  const { useRowRemote } = await import('./outline-item/useRowRemote.js')
  // Imported after the modules reset, so the context is the one the rows are drawn in.
  const { useOutlinerContext } = await import('../contexts/OutlinerContext.js')

  /** The row primitive's stand-in: editable unless the outline is read only, and open on the rows under it. */
  function StubRow({ item, ancestorIds, onHoist }: OutlineItemProps) {
    const { readOnly } = useOutlinerContext()
    const remote = useRowRemote(item, { rows: false, task: false })
    return (
      <div className="stub-row" data-row={item.block.id} data-kind={String(item.block.kind)}>
        <span className="stub-text" contentEditable={!readOnly} suppressContentEditableWarning>
          {item.block.content}
        </span>
        {remote?.holds === true && (
          <RemoteRows
            host={{ blockId: item.block.id, placementId: item.placement?.id, place: item.placement?.id ?? item.block.id }}
            parentBlockId=""
            ancestorIds={ancestorIds}
            tagContext={null}
            onHoist={onHoist}
            reference={remote.reference}
            parentId={remote.parentId}
            depth={remote.depth}
            Row={StubRow}
          />
        )}
      </div>
    )
  }

  const view = render(
    <RemoteRows
      host={{ blockId: 'reader-row', placementId: 'reader-place', place: 'reader-place' }}
      parentBlockId="reader-parent"
      ancestorIds={[]}
      tagContext={null}
      onHoist={() => {}}
      reference={LIST}
      parentId={LIST.id}
      depth={1}
      Row={StubRow}
    />,
  )
  await settle()
  return view
}

const rowsIn = (container: HTMLElement) => container.querySelectorAll('.stub-row')

describe('the rows under another person’s node', () => {
  it('draws 40 rows, none of them editable, and stops typing before it reaches them', async () => {
    under.set(
      LIST.id,
      Array.from({ length: 40 }, (_, k) => row(idOf(k), `Book ${String(k)}`)),
    )
    const { container } = await draw()
    expect(rowsIn(container)).toHaveLength(40)
    const texts = [...container.querySelectorAll<HTMLElement>('.stub-text')]
    expect(texts.every((text) => text.getAttribute('contenteditable') === 'false')).toBe(true)
    const typing = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: 'x' })
    texts[0]?.dispatchEvent(typing)
    expect(typing.defaultPrevented).toBe(true)
    expect(container.querySelector('.outline-show-more')).toBeNull()
  })

  it('draws the first 50 of 5,000 rows and 200 more at a press, asking the next page as it needs it', async () => {
    under.set(
      LIST.id,
      Array.from({ length: 5000 }, (_, k) => row(idOf(k), `Book ${String(k)}`)),
    )
    const { container, getByRole } = await draw()
    expect(rowsIn(container)).toHaveLength(50)
    expect(pages).toEqual([{ parent: LIST.id, from: 0 }])
    fireEvent.click(getByRole('button', { name: 'Show 200 more' }))
    await settle()
    expect(rowsIn(container)).toHaveLength(250)
    expect(pages).toEqual([
      { parent: LIST.id, from: 0 },
      { parent: LIST.id, from: 200 },
    ])
  })

  it('ends a chain 60 levels deep at 50 levels, with the line that says so', async () => {
    const { OVER } = await import('../lib/remote-words.js')
    under.set(LIST.id, [row(idOf(1), 'Level 1', 1)])
    for (let level = 1; level < 60; level++) under.set(idOf(level), [row(idOf(level + 1), `Level ${String(level + 1)}`, 1)])
    const { container, getByText } = await draw()
    expect(rowsIn(container)).toHaveLength(DEPTH_MOST)
    expect(getByText(OVER.depth)).toBeTruthy()
    // Nothing past the last level is asked.
    expect(pages.some((page) => page.parent === idOf(DEPTH_MOST))).toBe(false)
  })

  it('draws a node listed under itself once', async () => {
    under.set(LIST.id, [row(LIST.id, 'Reading list', 1)])
    const { container } = await draw()
    expect(container.querySelectorAll(`[data-row="${remoteRowId(LIST)}"]`)).toHaveLength(1)
    expect(pages).toHaveLength(1)
  })

  it('shows a formula in another person’s text as its characters, with no value worked out', async () => {
    const formula = '{\u2060=1+1}'
    under.set(LIST.id, [row(idOf(1), formula)])
    const { container } = await draw()
    const drawn = container.querySelector<HTMLElement>('.stub-row')
    expect(drawn?.dataset.kind).toBe('null')
    expect(drawn?.querySelector('.stub-text')?.textContent).toBe(formula)
    expect(container.textContent).not.toContain('2')
  })
})
