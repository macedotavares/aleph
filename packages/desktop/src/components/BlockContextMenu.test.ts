// The row menu's entries as a surface offers them (`RowGestures.menuOffers`):
// quick capture's window keeps what the row holds and Delete, and a group
// left empty draws no divider. Then the parts the menu draws them in: two
// columns when the block has entries on both sides (backlog #1625).

import { createElement } from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BlockContextMenu, blockMenuEntries, blockMenuLayout } from './BlockContextMenu.js'

const run = () => {}
const every = {
  onAddTag: run,
  onEditNote: run,
  onToggleCheckbox: run,
  onAttachFile: run,
  onOtherNames: run,
  onTurnIntoSearch: run,
  onTurnIntoCode: run,
  onMoveTo: run,
  onBringBack: run,
  onDuplicate: run,
  onWrap: run,
  onUnwrap: run,
  onOpenInNewTab: run,
  onPin: run,
  onShowInGraph: run,
  onShowHistory: run,
  onCopyLink: run,
  canDelete: true,
  onDelete: run,
}
const ids = (entries: ReturnType<typeof blockMenuEntries>) => entries.map((e) => (e === 'divider' ? '|' : e.id))

describe('the row menu on a surface that offers some of it', () => {
  it('offers every entry when the surface says nothing', () => {
    expect(ids(blockMenuEntries(every))).toEqual([
      'add-tag', 'note', 'checkbox', 'attach-file', 'other-names', '|',
      'turn-into-search', 'turn-into-code', '|',
      'move-to', 'bring-back', 'duplicate', 'wrap', 'unwrap', '|',
      'open-in-new-tab', 'pin', 'show-in-graph', 'history', 'copy-link', '|',
      'delete',
    ])
  })

  // Bring back on… (#128), Put under a new row (#143) and Unwrap (#150), where the row sits.
  it('names a selection\'s Put under a new row by its count', () => {
    const labels = (batchCount?: number) =>
      blockMenuEntries({ ...every, batchCount }).flatMap((e) => (e === 'divider' || !['bring-back', 'wrap', 'unwrap'].includes(e.id) ? [] : [e.label]))
    expect(labels()).toEqual(['Bring back on…', 'Put under a new row', 'Unwrap'])
    expect(labels(3)).toEqual(['Bring back on…', 'Put 3 blocks under a new row', 'Unwrap'])
  })

  it('keeps only what the surface offers, with no empty group', () => {
    const offers = (id: string) => ['add-tag', 'note', 'checkbox', 'attach-file', 'delete'].includes(id)
    expect(ids(blockMenuEntries({ ...every, offers }))).toEqual(['add-tag', 'note', 'checkbox', 'attach-file', '|', 'delete'])
  })

  it('leaves no divider at the end when Delete is not offered', () => {
    expect(ids(blockMenuEntries({ ...every, offers: (id) => id === 'note' }))).toEqual(['note'])
  })
})

describe('the parts the row menu draws its entries in', () => {
  const groupIds = (groups: ReturnType<typeof blockMenuLayout>['change']) => groups.map((group) => group.map((e) => e.id))

  it('puts what changes the block on the left, where to see it on the right, and Delete last', () => {
    const { lead, change, see, end } = blockMenuLayout({ ...every, onEditLinkLabel: run, extraItems: [{ label: 'Restore', onSelect: run }] })
    expect(groupIds(lead)).toEqual([['edit-label']])
    expect(groupIds(change)).toEqual([
      ['add-tag', 'note', 'checkbox', 'attach-file', 'other-names'],
      ['turn-into-search', 'turn-into-code'],
      ['move-to', 'bring-back', 'duplicate', 'wrap', 'unwrap'],
    ])
    expect(groupIds(see)).toEqual([['open-in-new-tab', 'pin', 'show-in-graph', 'history', 'copy-link']])
    expect(groupIds(end)).toEqual([['extra-Restore'], ['delete']])
  })

  it('keeps the one list in the order it had, for the palette and `/`', () => {
    const p = { ...every, onEditLinkLabel: run, extraItems: [{ label: 'Restore', onSelect: run }] }
    const { lead, change, see, end } = blockMenuLayout(p)
    const flat = [...lead, ...change, ...see, ...end].flatMap((group, i) => [...(i === 0 ? [] : ['|']), ...group.map((e) => e.id)])
    expect(ids(blockMenuEntries(p))).toEqual(flat)
  })

  const drawn = (props: Parameters<typeof blockMenuEntries>[0]) => {
    render(createElement(BlockContextMenu, { x: 10, y: 10, onClose: run, ...props }))
    const menu = document.querySelector('.block-context-menu')
    const column = (n: number) =>
      [...(menu?.querySelectorAll(`.block-context-menu-column:nth-child(${n}) .block-context-menu-label`) ?? [])].map((el) => el.textContent)
    return { columns: menu?.querySelectorAll('.block-context-menu-column').length, left: column(1), right: column(2) }
  }

  it('draws two columns when the block has entries on both sides', () => {
    const { columns, left, right } = drawn(every)
    expect(columns).toBe(2)
    expect(left).toEqual(expect.arrayContaining(['Add tag', 'Turn into search node', 'Move to…', 'Duplicate']))
    expect(right).toEqual(['Open in new tab', 'Pin to sidebar', 'Show in graph', 'History', 'Copy link'])
    // Delete is in neither: it closes the menu across both.
    expect([...left, ...right]).not.toContain('Delete block')
  })

  it('draws one column when the surface offers one side only', () => {
    const offers = (id: string) => ['add-tag', 'note', 'checkbox', 'attach-file', 'delete'].includes(id)
    expect(drawn({ ...every, offers }).columns).toBe(0)
  })
})
