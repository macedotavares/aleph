// The row menu's entries as a surface offers them (`RowGestures.menuOffers`):
// quick capture's window keeps what the row holds and Delete, and a group
// left empty draws no divider. Then the parts the menu draws them in: two
// columns when the block has entries on both sides (backlog #1625).

import { createElement } from 'react'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { catalogAction } from '@aleph/shared'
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
      'add-tag',
      'note',
      'checkbox',
      'attach-file',
      'other-names',
      '|',
      'turn-into-search',
      'turn-into-code',
      '|',
      'move-to',
      'bring-back',
      'duplicate',
      'wrap',
      'unwrap',
      '|',
      'open-in-new-tab',
      'pin',
      'show-in-graph',
      'history',
      'copy-link',
      'share',
      '|',
      'delete',
    ])
  })

  // Bring back on… (#128), Put under a new row (#143) and Unwrap (#150), where the row sits.
  it("names a selection's Put under a new row by its count", () => {
    const labels = (batchCount?: number) =>
      blockMenuEntries({ ...every, batchCount }).flatMap((e) => (e === 'divider' || !['bring-back', 'wrap', 'unwrap'].includes(e.id) ? [] : [e.label]))
    expect(labels()).toEqual(['Bring back on…', 'Put under a new row', 'Unwrap'])
    expect(labels(3)).toEqual(['Bring back on…', 'Put 3 nodes under a new row', 'Unwrap'])
  })

  // A selection holding a shared node's home row moves that node alone (1b.2), so Move to… counts what it takes.
  it('names a selection’s Move to… by the nodes it takes', () => {
    const moveLabel = (batchCount: number, moveCount?: number) =>
      blockMenuEntries({ ...every, batchCount, moveCount }).flatMap((e) => (e !== 'divider' && e.id === 'move-to' ? [e.label] : []))
    expect(moveLabel(3)).toEqual(['Move 3 nodes to…'])
    expect(moveLabel(3, 2)).toEqual(['Move 2 nodes to…'])
    expect(moveLabel(3, 1)).toEqual(['Move to…'])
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
    const { lead, change, see, end } = blockMenuLayout({
      ...every,
      onEditLinkLabel: run,
      extraItems: [{ icon: 'arrow_undo' as const, label: 'Restore', onSelect: run }],
    })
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
    const p = { ...every, onEditLinkLabel: run, extraItems: [{ icon: 'arrow_undo' as const, label: 'Restore', onSelect: run }] }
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

describe('the property entry', () => {
  const entries = (addFieldMultiCount?: number) => blockMenuEntries({ ...every, onAddField: run, addFieldMultiCount })
  const entry = (addFieldMultiCount?: number) => entries(addFieldMultiCount).flatMap((e) => (e !== 'divider' && e.id === 'add-field' ? [e] : []))[0]
  const ids = (addFieldMultiCount?: number) => entries(addFieldMultiCount).map((e) => (e === 'divider' ? e : e.id))

  it('names the entry for a selection, and for one row', () => {
    expect(entry(5)?.label).toBe('Set property on 5 nodes…')
    expect(entry(1200)?.label).toBe('Set property on 1,200 nodes…')
    expect(entry(1)?.label).toBe('Add property…')
    expect(entry()?.label).toBe('Add property…')
  })

  it('keeps its place and its icon', () => {
    expect(ids(5)).toEqual(ids())
    expect(entry(5)?.icon).toBe('text_field')
  })
})

// Every entry has an icon (backlog #2141), so the list is quick to scan, and no two entries that can
// stand in one menu share one. An entry the menu lists once per property ("Set as …") repeats its own.
describe('the icons the row menu draws', () => {
  // Every state the menu's entries take, with all that can stand together beside each.
  const both = {
    ...every,
    onAddField: run,
    onPickIcon: run,
    onView: run,
    onConnect: run,
    onCopyPublicLink: run,
    onUnpublish: run,
    onBuildText: run,
    buildTextTag: 'meeting',
  }
  const link = (kept: boolean, shown: boolean) => [
    { icon: 'open' as const, label: 'Open link', onSelect: run },
    { icon: 'copy' as const, label: 'Copy address', onSelect: run },
    ...(kept
      ? [
          { icon: 'document_arrow_right' as const, label: 'Show page', onSelect: run },
          { icon: 'document' as const, label: 'Open page', onSelect: run },
        ]
      : []),
    { icon: 'archive' as const, label: 'Keep page…', onSelect: run },
    { icon: shown ? ('eye_off' as const) : ('eye' as const), label: 'Show preview', onSelect: run },
    { icon: 'edit' as const, label: 'Edit link…', onSelect: run },
    { icon: 'link_dismiss' as const, label: 'Remove link', onSelect: run },
  ]
  const states: Record<string, Parameters<typeof blockMenuEntries>[0]> = {
    'a plain row': { ...both, onPublish: run, onCopyPublicLink: undefined, onUnpublish: undefined },
    'a row with a note and a checkbox, pinned, published and changed since': {
      ...both,
      hasNote: true,
      hasCheckbox: true,
      onPin: undefined,
      onUnpin: run,
      onOpenToSide: run,
      onPublishChanges: run,
    },
    'a search node in the side pane': { ...both, onTurnIntoSearch: undefined, onTurnIntoCode: undefined, onTurnIntoPlain: run, onOpenInMainView: run },
    'a code block': { ...both, onTurnIntoSearch: undefined, onTurnIntoCode: undefined, onTurnIntoText: run, onPickLanguage: run },
    'a selection': { ...every, batchCount: 3, addTagMultiCount: 3, deleteAs: { icon: 'delete', label: 'Delete 3 nodes' } },
    'a pill': { ...both, onEditLinkLabel: run, setFieldEntries: [{ label: 'Set as Author', run }] },
    'a web link': { ...both, linkItems: link(false, false) },
    'a kept web link with its preview open': { ...both, linkItems: link(true, true) },
    'a file’s chip': {
      ...both,
      extraItems: [
        { icon: 'document_arrow_right', label: 'Open file page', onSelect: run },
        { icon: 'rename_a', label: 'Rename file…', onSelect: run },
      ],
    },
    'a property’s row in the properties': {
      ...both,
      extraItems: [{ icon: 'tag_add', label: 'Add to task properties', onSelect: run }],
      deleteAs: { icon: 'dismiss', label: 'Remove from this block' },
    },
  }

  it.each(Object.entries(states))('gives each entry of %s one of its own', (_, props) => {
    const entries = blockMenuEntries(props).flatMap((e) => (e === 'divider' ? [] : [e]))
    const byIcon = new Map<string, string[]>()
    for (const e of entries) byIcon.set(e.icon, [...(byIcon.get(e.icon) ?? []), e.label])
    expect([...byIcon.values()].filter((labels) => labels.length > 1)).toEqual([])

    render(createElement(BlockContextMenu, { x: 10, y: 10, onClose: run, ...props }))
    const items = [...document.querySelectorAll('.block-context-menu-item')]
    expect(items).toHaveLength(entries.length)
    for (const item of items) {
      // The icon stands first, and only the label is read aloud.
      expect(item.querySelectorAll('svg.icon'), item.textContent).toHaveLength(1)
      expect(item.firstElementChild?.firstElementChild?.matches('svg.icon[aria-hidden="true"]'), item.textContent).toBe(true)
    }
  })

  it('tells the two states of an entry apart where what it does differs', () => {
    const icon = (props: Parameters<typeof blockMenuEntries>[0], id: string) => blockMenuEntries(props).find((e) => e !== 'divider' && e.id === id)
    expect(icon({ ...every, hasCheckbox: true }, 'checkbox')).toMatchObject({ label: 'Remove checkbox', icon: 'square_dismiss' })
    expect(icon(every, 'checkbox')).toMatchObject({ label: 'Add checkbox', icon: 'checkbox_checked' })
    expect(icon({ ...every, hasNote: true }, 'note')).toMatchObject({ label: 'Edit note', icon: 'note' })
    expect(icon(every, 'pin')).toMatchObject({ icon: 'pin' })
    expect(icon({ ...every, onUnpin: run }, 'unpin')).toMatchObject({ icon: 'pin_off' })
  })
})

describe('a selection’s counts', () => {
  const run = () => {}
  const labels = (n: number) =>
    blockMenuEntries({
      canDelete: true,
      onDelete: run,
      onAddTag: run,
      addTagMultiCount: n,
      batchCount: n,
      onMoveTo: run,
      onDuplicate: run,
      onWrap: run,
    }).flatMap((e) => (e === 'divider' ? [] : [e.label]))

  it('say nodes, with thousands separated', () => {
    expect(labels(1200)).toEqual(
      expect.arrayContaining(['Add tag to 1,200 nodes…', 'Move 1,200 nodes to…', 'Duplicate 1,200 nodes', 'Put 1,200 nodes under a new row']),
    )
  })

  it('offers no Add tag to a selection with no node to tag', () => {
    expect(labels(0)).not.toContain('Add tag')
  })
})
