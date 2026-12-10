import type { ReactNode } from 'react'
import { formatKeys } from '../lib/actions.js'
import { ContextMenu } from './ContextMenu.js'
import type { BlockMenuActions } from '../hooks/useBlockMenuActions.js'
import { present } from '@aleph/shared'

/** An entry a surface adds to a row's menu (`OutlineItem`'s `menuExtras`). */
export interface MenuExtra {
  label: string
  /** What the menu draws in place of the label: a tag's name as `TagName` draws it. */
  content?: ReactNode
  onSelect: () => void
}

/** The entries the block decides for itself (`useBlockMenuActions`), typed there. */
type FromTheBlock = 'onPin' | 'onUnpin' | 'onCopyLink' | 'onShowHistory' | 'onTurnIntoSearch' | 'onTurnIntoPlain' | 'onTurnIntoCode' | 'onTurnIntoText' | 'onPickLanguage'

interface BlockContextMenuProps extends Pick<BlockMenuActions, FromTheBlock> {
  x: number
  y: number
  onClose: () => void
  // Optional — when omitted, the entry is hidden (e.g. value blocks that
  // don't expose a tag-input affordance).
  onAddTag?: (() => void) | undefined
  // When the right-clicked row is part of an active multi-selection, the
  // "Add tag" entry retitles to "Add tag to N blocks" and the submit path
  // applies the tag to all selected blocks. Caller passes the count;
  // anything > 1 flips the label.
  addTagMultiCount?: number | undefined
  // Opens the rendering's note editor (O6). Omitted where the surface shows
  // no notes. `hasNote` picks "Edit note" over "Add note".
  onEditNote?: (() => void) | undefined
  /** "Attach file…" (A2, docs/plans/attachments.md). */
  onAttachFile?: (() => void) | undefined
  hasNote?: boolean | undefined
  // Opens the block's names editor (docs/plans/other-names.md). Omitted where
  // the block takes no other names.
  onOtherNames?: (() => void) | undefined
  // Adds the row's checkbox, or takes it off (O8). Omitted where the block
  // cannot be a task. `hasCheckbox` picks "Remove checkbox".
  onToggleCheckbox?: (() => void) | undefined
  hasCheckbox?: boolean | undefined
  // Disabled when the block is protected (Root, Library, Days, Properties).
  canDelete: boolean
  onDelete: () => void
  // What Delete does here, when it leaves the block alone ("Remove from
  // search"). Defaults to "Delete block".
  deleteLabel?: string | undefined
  // Opens the block in a new tab (W1, docs/plans/tabs-and-windows.md).
  onOpenInNewTab?: (() => void) | undefined
  // Opens the block in the split's side pane (W3).
  onOpenToSide?: (() => void) | undefined
  /** Inside the side pane: the node in the main view, as Shift opens it there. */
  onOpenInMainView?: (() => void) | undefined
  // How the list under the block shows (V1, docs/plans/views.md): sort,
  // filter, group. Where the rendering shows the block's children.
  onView?: (() => void) | undefined
  // Open the Graph view focused on this block. Hidden for anchor blocks
  // and transient placeholder rows that have no persistent identity.
  onShowInGraph?: (() => void) | undefined
  // Connect…: the paths from this block to one picked next (TQ1,
  // docs/plans/trail-queries.md). Hidden for anchor blocks and selections.
  onConnect?: (() => void) | undefined
  /** Duplicate: the row, or the selection's rows when `batchCount` says so (Cmd+D). */
  onDuplicate?: (() => void) | undefined
  // Open the `move to…` picker. Hidden for rows with no placement of their
  // own (a property value) and for protected blocks.
  onMoveTo?: (() => void) | undefined
  // Bring back on…: the node placed on a day picked from today on, as well
  // as where it is (backlog #128). One block's, with a place of its own.
  onBringBack?: (() => void) | undefined
  // Put under a new row (backlog #143): the row, or `batchCount` rows of one
  // list, under a new row made in their place.
  onWrap?: (() => void) | undefined
  // Unwrap (backlog #150): the row's own rows lifted into its place.
  onUnwrap?: (() => void) | undefined
  // Opened on a row of a multi-selection: how many blocks Move to… takes.
  batchCount?: number | undefined
  // Right-clicked on an inline link pill: edit that link's label.
  onEditLinkLabel?: (() => void) | undefined
  // Right-clicked on a pill: the row's fields that accept its node, each
  // set to it by its entry (FD1, docs/plans/fields.md).
  setFieldEntries?: Array<{ label: string; run: () => void }> | undefined
  extraItems?: MenuExtra[] | undefined
  /** A web link's row: its link's own group, first (Keep page…, the preview, Edit link label…; 2026-11-17). */
  linkItems?: MenuExtra[] | undefined
  /** Which entries the surface offers, by id; unset offers every one (`RowGestures.menuOffers`). */
  offers?: ((id: string) => boolean) | undefined
}

/** One entry of a block's menu, as the menu draws it and the palette lists it. */
export interface BlockMenuEntry {
  /** Stable: the palette's action id, `row.` and this. */
  id: string
  label: string
  /** What the menu draws in place of the label; the palette keeps the label. */
  content?: ReactNode
  run: () => void
  destructive?: boolean
  disabled?: boolean
  /** The key that does the same, shown in the palette (K1) and the menu. */
  keys?: string
  /**
   * The modifier a click takes to do the same, on a link, a pill or a
   * bullet's double click: shown in the menu alone, since no key alone runs
   * it (2026-11-19).
   */
  clickKeys?: string
}

type EntryProps = Omit<BlockContextMenuProps, 'x' | 'y' | 'onClose'>

/**
 * A block's menu entries, in order, `'divider'` between the groups: the one
 * list the right-click menu draws and the palette and `/` read (K1,
 * docs/plans/command-palette.md), so an entry added here reaches all three.
 *
 * The groups, by theme (your ask, 2026-10-09, the menu had grown too long
 * to scan): the pill under the pointer; what the block holds (a tag, a
 * note, a checkbox, a file, its other names); what it is (the kinds); where
 * it sits (Move to…, Duplicate); where to see it (its list's view, a tab or
 * pane, the sidebar, the graph, its history); the surface's own entries;
 * and Delete. A group with no entry draws no divider.
 */
export function blockMenuEntries(p: EntryProps): Array<BlockMenuEntry | 'divider'> {
  const out: Array<BlockMenuEntry | 'divider'> = []
  const add = (id: string, label: string, run: (() => void | Promise<void>) | undefined, extra: Partial<BlockMenuEntry> = {}) => {
    if (run && p.offers?.(id) !== false) out.push({ id, label, run: () => void run(), ...extra })
  }
  const group = (fill: () => void) => {
    const at = out.length
    fill()
    if (out.length > at) out.push('divider')
  }
  // The pill the menu opened on: its label, and the row's fields it can fill.
  group(() => {
    if (!p.onEditLinkLabel) return
    add('edit-label', 'Edit label', p.onEditLinkLabel)
    p.setFieldEntries?.forEach((e, i) => { add(`set-field-${i}`, e.label, e.run) })
  })
  // A web link's row: its link's own, together (your Inbox of 2026-11-17).
  group(() => {
    for (const item of p.linkItems ?? []) add(`link-${item.label}`, item.label, item.onSelect)
  })
  // What the block holds.
  group(() => {
    add(
      'add-tag',
      p.addTagMultiCount && p.addTagMultiCount > 1 ? `Add tag to ${p.addTagMultiCount} blocks` : 'Add tag',
      p.onAddTag,
    )
    add('note', p.hasNote ? 'Edit note' : 'Add note', p.onEditNote, { keys: 'Alt+Enter' })
    add('checkbox', p.hasCheckbox ? 'Remove checkbox' : 'Add checkbox', p.onToggleCheckbox, { keys: 'Mod+Enter' })
    add('attach-file', 'Attach file…', p.onAttachFile)
    add('other-names', 'Other names…', p.onOtherNames)
  })
  // What it is.
  group(() => {
    add('turn-into-search', 'Turn into search node', p.onTurnIntoSearch)
    add('turn-into-plain', 'Turn into plain block', p.onTurnIntoPlain)
    add('turn-into-code', 'Turn into code block', p.onTurnIntoCode)
    add('turn-into-text', 'Turn into text', p.onTurnIntoText)
    add('language', 'Language…', p.onPickLanguage)
  })
  // Where it sits.
  group(() => {
    add('move-to', p.batchCount && p.batchCount > 1 ? `Move ${p.batchCount} blocks to…` : 'Move to…', p.onMoveTo)
    add('bring-back', 'Bring back on…', p.onBringBack)
    add(
      'duplicate',
      p.batchCount !== undefined && p.batchCount > 1 ? `Duplicate ${p.batchCount} blocks` : 'Duplicate',
      p.onDuplicate,
      { keys: 'Mod+D' },
    )
    add('wrap', p.batchCount !== undefined && p.batchCount > 1 ? `Put ${p.batchCount} blocks under a new row` : 'Put under a new row', p.onWrap)
    add('unwrap', 'Unwrap', p.onUnwrap)
  })
  // Where to see it.
  group(() => {
    add('view', 'View…', p.onView)
    // The modifier a click opens it with, from a link, a pill or a bullet's
    // double click: Cmd a new tab, Shift the other pane (W1, W3).
    add('open-in-new-tab', 'Open in new tab', p.onOpenInNewTab, { clickKeys: 'Mod' })
    add('open-to-side', 'Open to the side', p.onOpenToSide, { clickKeys: 'Shift' })
    add('open-in-main-view', 'Open in main view', p.onOpenInMainView, { clickKeys: 'Shift' })
    add('pin', 'Pin to sidebar', p.onPin)
    add('unpin', 'Unpin from sidebar', p.onUnpin)
    add('show-in-graph', 'Show in graph', p.onShowInGraph)
    add('connect', 'Connect…', p.onConnect)
    add('history', 'History', p.onShowHistory)
    add('copy-link', 'Copy link', p.onCopyLink)
  })
  // The surface's own.
  group(() => {
    for (const extra of p.extraItems ?? []) add(`extra-${extra.label}`, extra.label, extra.onSelect, extra.content === undefined ? {} : { content: extra.content })
  })
  add('delete', p.deleteLabel ?? 'Delete block', p.onDelete, { destructive: true, disabled: !p.canDelete })
  if (out.at(-1) === 'divider') out.pop()
  return out
}

// Floating menu shown on right-click of a block row. Wraps the generic
// ContextMenu primitive so positioning, outside-click, and Escape are
// handled uniformly across the app.
export function BlockContextMenu({ x, y, onClose, ...entryProps }: BlockContextMenuProps) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose} className="block-context-menu">
      {blockMenuEntries(entryProps).map((entry, i) =>
        entry === 'divider' ? (
          <div key={`divider-${i}`} className="block-context-menu-divider" />
        ) : (
          <button
            key={entry.id}
            className={`block-context-menu-item${entry.destructive ? ' destructive' : ''}`}
            disabled={entry.disabled}
            onMouseDown={(e) => { e.preventDefault() }}
            onClick={() => {
              if (entry.disabled) return
              entry.run()
              onClose()
            }}
          >
            <span className="block-context-menu-label">{entry.content ?? entry.label}</span>
            {/* Its key, as the palette lists it, or the modifier a click
                takes to open a node elsewhere (2026-11-19). */}
            {(entry.keys ?? entry.clickKeys) !== undefined && (
              <span className="block-context-menu-shortcut">{formatKeys(present((entry.keys ?? entry.clickKeys)))}</span>
            )}
          </button>
        ),
      )}
    </ContextMenu>
  )
}
