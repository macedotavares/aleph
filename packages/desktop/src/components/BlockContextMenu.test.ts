// The row menu's entries as a surface offers them (`RowGestures.menuOffers`):
// quick capture's window keeps what the row holds and Delete, and a group
// left empty draws no divider. Then the parts the menu draws them in: two
// columns when the block has entries on both sides (backlog #1625).

import { createElement } from 'react'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { catalogAction } from '../lib/action-catalog.js'
import { bindKeys, resetKeymap } from '../lib/keymap.js'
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
  onShare: run,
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
      'open-in-new-tab', 'pin', 'show-in-graph', 'history', 'copy-link', 'share', '|',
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

  // Share… is left out, never greyed, where the node can't be shared (`useBlockMenuActions.share.test.tsx` holds where).
  it('has no Share… where the row can’t be shared', () => {
    expect(ids(blockMenuEntries({ ...every, onShare: undefined }))).not.toContain('share')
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
    expect(groupIds(see)).toEqual([['open-in-new-tab', 'pin', 'show-in-graph', 'history', 'copy-link', 'share']])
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
    expect(right).toEqual(['Open in new tab', 'Pin to sidebar', 'Show in graph', 'History', 'Copy link', 'Share…'])
    // Delete is in neither: it closes the menu across both.
    expect([...left, ...right]).not.toContain('Delete block')
  })

  it('draws one column when the surface offers one side only', () => {
    const offers = (id: string) => ['add-tag', 'note', 'checkbox', 'attach-file', 'delete'].includes(id)
    expect(drawn({ ...every, offers }).columns).toBe(0)
  })
})

// Publishing's entries (docs/plans/n4-publish.md, 4.12): in the see group, after the node's own link, in
// the same order on the menu, the palette and `/`, and with the catalog's names.
describe('the row menu’s publishing entries', () => {
  const publishing = { onPublish: run, onPublishChanges: run, onCopyPublicLink: run, onUnpublish: run }
  const ids = new Set(['publish', 'publish-changes', 'copy-public-link', 'unpublish'])

  it('follows Copy link in the see group, in the order the plan gives', () => {
    const { see } = blockMenuLayout({ ...every, ...publishing })
    expect(see.map((group) => group.map((e) => e.id))).toEqual([
      ['open-in-new-tab', 'pin', 'show-in-graph', 'history', 'copy-link', 'share', 'publish', 'publish-changes', 'copy-public-link', 'unpublish'],
    ])
  })

  it('names each entry as the catalog does, with no keys of its own', () => {
    const entries = blockMenuEntries({ ...every, ...publishing }).flatMap((e) => (e === 'divider' || !ids.has(e.id) ? [] : [e]))
    expect(entries.map((e) => e.label)).toEqual(['Publish…', 'Publish changes…', 'Copy public link', 'Unpublish…'])
    for (const e of entries) {
      expect(catalogAction(`row.${e.id}`)?.name).toBe(e.label)
      expect(e.keys).toBeUndefined()
    }
  })

  it('draws only the entries the block gives: a published node in step has no Publish… or Publish changes…', () => {
    const drawn = blockMenuEntries({ ...every, onCopyPublicLink: run, onUnpublish: run }).flatMap((e) => (e === 'divider' ? [] : [e.id]))
    expect(drawn.filter((id) => ids.has(id))).toEqual(['copy-public-link', 'unpublish'])
  })
})

// The menu holds no key of its own: an entry shows the keys the action catalog gives `row.<id>`, as the
// person has bound them (backlog #1665: Add tag was the one entry that never showed its key).
describe('the keys the row menu shows', () => {
  afterEach(() => {
    resetKeymap()
  })
  const keysOf = (props: Parameters<typeof blockMenuEntries>[0]) =>
    Object.fromEntries(blockMenuEntries(props).flatMap((e) => (e === 'divider' ? [] : [[e.id, e.keys]])))

  it('shows, for every entry, the keys its catalog action has, and none for an action with none', () => {
    const shown = keysOf(every)
    for (const [id, keys] of Object.entries(shown)) expect(keys, id).toBe(catalogAction(`row.${id}`)?.keys)
    expect(shown['add-tag']).toBe('Mod+Shift+T')
    expect(shown['note']).toBe('Alt+Enter')
    expect(shown['duplicate']).toBe('Mod+D')
    expect(shown['pin']).toBeUndefined()
  })

  it('follows a rebinding, and shows nothing for an action the person left without keys', () => {
    bindKeys('row.add-tag', 'Mod+Shift+K')
    bindKeys('row.duplicate', null)
    const shown = keysOf(every)
    expect(shown['add-tag']).toBe('Mod+Shift+K')
    expect(shown['duplicate']).toBeUndefined()
  })
})
