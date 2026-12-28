// A node someone made public, read without placing it (docs/plans/network.md,
// rules 23 and 26): its rows as its author released them, in Following and in
// the window a public node's link opens, which needs nothing set up.

import type { RemoteReference } from '@aleph/shared'
import { placePublic } from '../hooks/useFollowing.js'
import { useRemoteHead } from '../hooks/useRemoteNode.js'
import { PLACE_WORDS } from '../lib/network-words.js'
import '../styles/network.css'
import { ConfirmDialog } from './ConfirmDialog.js'
import { OutlineItem } from './OutlineItem.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { PlaceButton } from './PlaceButton.js'
import { RemoteRows } from './RemoteRows.js'

/** The node's rows, read only. */
export function PublicRows({ reference }: { reference: RemoteReference }) {
  const place = `following:${reference.author}:${reference.id}`
  return (
    <OutlinerShell collapseStorageKey={null} readOnly className="outliner network-reading">
      <RemoteRows
        host={{ blockId: place, placementId: place, place }}
        parentBlockId=""
        ancestorIds={[]}
        tagContext={null}
        onHoist={() => undefined}
        reference={reference}
        parentId={reference.id}
        depth={1}
        Row={OutlineItem}
      />
    </OutlinerShell>
  )
}

export interface OpenedPage {
  reference: RemoteReference
  name: string
  handle: string
}

/** What a public node's link opens: whose it is, its rows, and a place for it in the outline. */
export function PublicNodeDialog({ page, onClose }: { page: OpenedPage; onClose: () => void }) {
  const head = useRemoteHead(page.reference)
  const name = head?.name ?? page.name
  return (
    <ConfirmDialog
      wide
      title={name}
      body={
        <div className="network-page">
          <PersonLine name={head?.author?.name ?? page.handle} handle={page.handle} />
          <PublicRows reference={page.reference} />
        </div>
      }
      confirmLabel="Done"
      cancelLabel={null}
      other={
        <PlaceButton
          label={PLACE_WORDS.button}
          field={PLACE_WORDS.field}
          onPick={(under) => {
            void placePublic(page.reference, name, under)
            onClose()
          }}
        />
      }
      onConfirm={onClose}
      onCancel={onClose}
    />
  )
}
