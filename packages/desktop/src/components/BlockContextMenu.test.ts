// The row menu's entries as a surface offers them (`RowGestures.menuOffers`):
// quick capture's window keeps what the row holds and Delete, and a group
// left empty draws no divider.

import { describe, expect, it } from 'vitest'
import { blockMenuEntries } from './BlockContextMenu.js'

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
