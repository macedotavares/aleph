// A node someone made public, read without placing it (docs/plans/network.md,
// rules 23 and 26): its rows as its author released them, in Following and in
// the window a public node's link opens, which needs nothing set up.

import type { RemoteReference } from '@aleph/shared'
import { useRef, useState, type ReactNode } from 'react'
import { placePublic } from '../hooks/useFollowing.js'
import { useRemoteHead } from '../hooks/useRemoteNode.js'
import { PLACE_WORDS } from '../lib/network-words.js'
import '../styles/network.css'
import { ConfirmDialog } from './ConfirmDialog.js'
import { ContextMenu } from './ContextMenu.js'
import { OutlineItem } from './OutlineItem.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { MoveToPicker } from './picker/MoveToPicker.js'
import { RemoteRows } from './RemoteRows.js'

interface PublicNodeMenuProps {
  at: { x: number; y: number }
  onClose: () => void
  onMoveTo: () => void
  /** Whether the node can't be placed yet: its name isn't read. */
  disabled?: boolean
  /** The list's own entries, after Move to…. */
  children?: ReactNode
}

/** A public node's row menu: Move to… puts it in the outline. */
export function PublicNodeMenu({ at, onClose, onMoveTo, disabled = false, children }: PublicNodeMenuProps) {
  return (
    <ContextMenu x={at.x} y={at.y} className="app-menu" onClose={onClose}>
      <div role="menu">
        <button
          type="button"
          role="menuitem"
          className="app-menu-item"
          disabled={disabled}
          onClick={() => {
            onClose()
            onMoveTo()
          }}
        >
          {PLACE_WORDS.menu}
        </button>
        {children}
      </div>
    </ContextMenu>
  )
}

/** The node as a row and what stands under it, read only. Its menu puts it in the outline. */
function PublicRows({ reference, name, onPlaced }: { reference: RemoteReference; name: string; onPlaced: () => void }) {
  const place = `following:${reference.author}:${reference.id}`
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [placing, setPlacing] = useState<HTMLElement | null>(null)
  const shell = useRef<HTMLDivElement>(null)
  return (
    <div ref={shell}>
      <OutlinerShell collapseStorageKey={null} readOnly className="outliner network-reading">
        <RemoteRows
          host={{ blockId: place, placementId: place, place }}
          parentBlockId=""
          ancestorIds={[]}
          tagContext={null}
          onHoist={() => undefined}
          reference={reference}
          parentId={reference.id}
          depth={0}
          Row={OutlineItem}
          whole
          onMenu={setMenu}
        />
      </OutlinerShell>
      {menu !== null && (
        <PublicNodeMenu
          at={menu}
          onClose={() => {
            setMenu(null)
          }}
          onMoveTo={() => {
            setPlacing(shell.current)
          }}
        />
      )}
      {placing !== null && (
        <MoveToPicker
          anchorEl={placing}
          blockIds={[]}
          parentId={null}
          onMove={(under) => {
            void placePublic(reference, name, under)
            onPlaced()
          }}
          onClose={() => {
            setPlacing(null)
          }}
        />
      )}
    </div>
  )
}

export interface OpenedPage {
  reference: RemoteReference
  name: string
  handle: string
}

/** What a public node's link opens: whose it is and its rows. */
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
          <PublicRows reference={page.reference} name={name} onPlaced={onClose} />
        </div>
      }
      confirmLabel="Done"
      cancelLabel={null}
      onConfirm={onClose}
      onCancel={onClose}
    />
  )
}
