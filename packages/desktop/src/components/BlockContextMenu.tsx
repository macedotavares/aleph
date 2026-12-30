import { Fragment, type ReactNode } from 'react'
import { formatKeys } from '../lib/actions.js'
import { effectiveKeys } from '../lib/keymap.js'
import { MENU } from '../lib/published-words.js'
import type { LineIcon } from '../lib/line-icon.js'
import type { DeleteEntry } from '../lib/row-gestures.js'
import { ContextMenu } from './ContextMenu.js'
import { MenuEntry } from './MenuEntry.js'
import type { BlockMenuActions } from '../hooks/useBlockMenuActions.js'

/** An entry a surface adds to a row's menu (`OutlineItem`'s `menuExtras`). */
export interface MenuExtra {
  /** Drawn before the label, one no other entry of the row's menu has. */
  icon: LineIcon
  /** The icon's filled drawing: "Delete for good…" beside Delete. */
  filled?: boolean
  label: string
  /** What the menu draws in place of the label: a tag's name as `TagName` draws it. */
  content?: ReactNode
  onSelect: () => void
}

/** The entries the block decides for itself (`useBlockMenuActions`), typed there. */
type FromTheBlock =
  | 'onPin'
  | 'onUnpin'
  | 'onCopyLink'
  | 'onShowHistory'
  | 'onTurnIntoSearch'
  | 'onTurnIntoPlain'
  | 'onTurnIntoCode'
  | 'onTurnIntoText'
  | 'onPickLanguage'
  | 'onBuildText'
  | 'buildTextTag'
  | 'onPublish'
  | 'onPublishChanges'
  | 'onCopyPublicLink'
  | 'onUnpublish'

interface BlockContextMenuProps extends Pick<BlockMenuActions, FromTheBlock> {
  x: number
  y: number
  onClose: () => void
  // Optional — when omitted, the entry is hidden (e.g. value blocks that
  // don't expose a tag-input affordance).
  onAddTag?: (() => void) | undefined
  /** Add property… (docs/plans/ad-hoc-keys.md): omitted where the node takes no fields. */
  onAddField?: (() => void) | undefined
  // When the right-clicked row is part of an active multi-selection, the
  // "Add tag" entry retitles to "Add tag to N nodes…" and the submit path
  // applies the tag to all selected nodes. Caller passes the count;
  // anything > 1 flips the label.
  addTagMultiCount?: number | undefined
  /** On a selection, how many nodes the property entry sets (#2143); above one it reads "Set property on N nodes…". */
  addFieldMultiCount?: number | undefined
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
  // What Delete does here, when it is not "Delete block" ("Remove from
  // search", "Delete 3 nodes").
  deleteAs?: DeleteEntry | undefined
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
  /** Share… (docs/plans/shared-node.md, step 9): omitted where the node can't be shared, and where identity is off. */
  onShare?: (() => void) | undefined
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
  // Opened on a row of a multi-selection: how many blocks it holds.
  batchCount?: number | undefined
  // How many nodes Move to… takes from that selection: its rows at a shared node's home alone, when it holds any.
  moveCount?: number | undefined
  // Right-clicked on an inline link pill: edit that link's label.
  onEditLinkLabel?: (() => void) | undefined
  // Right-clicked on a link to a node: its text stays, the link goes (#2217).
  onRemoveLink?: (() => void) | undefined
  /** Export…: the File menu's print and exports, for this node and what's under it (#2215). */
  onExport?: (() => void) | undefined
  // Right-clicked on a pill: the row's fields that accept its node, each
  // set to it by its entry (FD1, docs/plans/fields.md).
  setFieldEntries?: Array<{ label: string; run: () => void }> | undefined
  /** Icon…: the emoji panel for the node's icon (docs/plans/page-icons-and-covers.md). */
  onPickIcon?: (() => void) | undefined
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
  /** Drawn before the label in the menu alone. Two entries of one menu never share one, but for an entry listed once per tag or property. */
  icon: LineIcon
  filled?: boolean | undefined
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

/** Entries the menu draws together, a divider between one group and the next. */
type MenuGroup = BlockMenuEntry[]

/**
 * A block's menu entries by the part of the menu that draws them (backlog
 * #1625, docs/plans/row-menu-columns.md), each part's groups in order and a
 * group with no entry left out.
 *
 * The groups, by theme (your ask, 2026-10-09, the menu had grown too long
 * to scan): the pill under the pointer, and a web link's own (`lead`, across
 * the menu, first); what the block holds, what it is and where it sits
 * (`change`, the left column); where to see it (`see`, the right column);
 * the surface's own entries, and Delete (`end`, across the menu, last).
 */
export interface BlockMenuLayout {
  lead: MenuGroup[]
  change: MenuGroup[]
  see: MenuGroup[]
  end: MenuGroup[]
}

/** A count as the copy writes it: 1,200. */
const count = (n: number): string => n.toLocaleString('en')

type Add = (id: string, icon: LineIcon, label: string, run: (() => void | Promise<void>) | undefined, extra?: Partial<BlockMenuEntry>) => void

export function blockMenuLayout(p: EntryProps): BlockMenuLayout {
  const groups = (...fills: Array<(add: Add) => void>): MenuGroup[] =>
    fills.flatMap((fill) => {
      const group: MenuGroup = []
      fill((id, icon, label, run, extra = {}) => {
        if (!run || p.offers?.(id) === false) return
        // Its keys come from the action catalog (`row.<id>`) and the person's own bindings, so an entry
        // the catalog gives keys shows them with nothing said here (backlog #1665).
        const keys = effectiveKeys(`row.${id}`)
        group.push({ id, icon, label, run: () => void run(), ...extra, ...(keys === undefined ? {} : { keys }) })
      })
      return group.length > 0 ? [group] : []
    })
  const many = (n: number | undefined): n is number => n !== undefined && n > 1
  const moving = p.moveCount ?? p.batchCount
  return {
    lead: groups(
      // The pill the menu opened on: its label, and the row's fields it can fill.
      (add) => {
        if (!p.onEditLinkLabel) return
        add('edit-label', 'edit', 'Edit label', p.onEditLinkLabel)
        if (p.onRemoveLink) add('remove-link', 'link_dismiss', 'Remove link', p.onRemoveLink)
        p.setFieldEntries?.forEach((e, i) => { add(`set-field-${i}`, 'mention', e.label, e.run) })
      },
      // A web link's row: its link's own, together (your Inbox of 2026-11-17).
      (add) => { for (const item of p.linkItems ?? []) add(`link-${item.label}`, item.icon, item.label, item.onSelect) },
    ),
    change: groups(
      // What the block holds.
      (add) => {
        add('add-tag', 'tag', many(p.addTagMultiCount) ? `Add tag to ${count(p.addTagMultiCount)} nodes…` : 'Add tag', p.addTagMultiCount === 0 ? undefined : p.onAddTag)
        add('add-field', 'text_field', many(p.addFieldMultiCount) ? `Set property on ${count(p.addFieldMultiCount)} nodes…` : 'Add property…', p.onAddField)
        add('note', 'note', p.hasNote ? 'Edit note' : 'Add note', p.onEditNote)
        add('checkbox', p.hasCheckbox ? 'square_dismiss' : 'checkbox_checked', p.hasCheckbox ? 'Remove checkbox' : 'Add checkbox', p.onToggleCheckbox)
        add('attach-file', 'attach', 'Attach file…', p.onAttachFile)
        add('other-names', 'text_case_title', 'Other names…', p.onOtherNames)
        add('icon', 'emoji', 'Icon…', p.onPickIcon)
      },
      // What it is.
      (add) => {
        add('turn-into-search', 'search', 'Turn into search node', p.onTurnIntoSearch)
        add('turn-into-plain', 'text_align_left', 'Turn into plain block', p.onTurnIntoPlain)
        add('turn-into-code', 'code', 'Turn into code block', p.onTurnIntoCode)
        add('turn-into-text', 'text_align_left', 'Turn into text', p.onTurnIntoText)
        add('language', 'braces', 'Language…', p.onPickLanguage)
        // A row an edit outside Aleph stopped building (backlog #31, D6).
        add('build-text', 'math_formula', `Build text from #${p.buildTextTag ?? ''}`, p.onBuildText)
      },
      // Where it sits.
      (add) => {
        add('move-to', 'folder_arrow_right', many(moving) ? `Move ${count(moving)} nodes to…` : 'Move to…', p.onMoveTo)
        add('bring-back', 'calendar_arrow_right', 'Bring back on…', p.onBringBack)
        add('duplicate', 'square_multiple', many(p.batchCount) ? `Duplicate ${count(p.batchCount)} nodes` : 'Duplicate', p.onDuplicate)
        add('wrap', 'text_bullet_list_tree', many(p.batchCount) ? `Put ${count(p.batchCount)} nodes under a new row` : 'Put under a new row', p.onWrap)
        add('unwrap', 'arrow_step_out', 'Unwrap', p.onUnwrap)
      },
    ),
    see: groups((add) => {
      add('view', 'options', 'View…', p.onView)
      // The modifier a click opens it with, from a link, a pill or a bullet's
      // double click: Cmd a new tab, Shift the other pane (W1, W3).
      add('open-in-new-tab', 'tab_desktop', 'Open in new tab', p.onOpenInNewTab, { clickKeys: 'Mod' })
      add('open-to-side', 'panel_right', 'Open to the side', p.onOpenToSide, { clickKeys: 'Shift' })
      add('open-in-main-view', 'panel_left', 'Open in main view', p.onOpenInMainView, { clickKeys: 'Shift' })
      add('pin', 'pin', 'Pin to sidebar', p.onPin)
      add('unpin', 'pin_off', 'Unpin from sidebar', p.onUnpin)
      add('show-in-graph', 'molecule', 'Show in graph', p.onShowInGraph)
      add('connect', 'flow', 'Connect…', p.onConnect)
      add('history', 'history', 'History', p.onShowHistory)
      add('copy-link', 'link', 'Copy link', p.onCopyLink)
      add('share', 'people', 'Share…', p.onShare)
      add('export', 'arrow_export_ltr', 'Export…', p.onExport)
      // Publishing (docs/plans/n4-publish.md, 4.12), after the node's own link.
      add('publish', 'globe', MENU.publish, p.onPublish)
      add('publish-changes', 'globe_sync', MENU.publishChanges, p.onPublishChanges)
      add('copy-public-link', 'share', MENU.copyLink, p.onCopyPublicLink)
      add('unpublish', 'globe_off', MENU.unpublish, p.onUnpublish)
    }),
    end: groups(
      // The surface's own.
      (add) => {
        for (const extra of p.extraItems ?? []) add(`extra-${extra.label}`, extra.icon, extra.label, extra.onSelect, { content: extra.content, filled: extra.filled })
      },
      (add) => { add('delete', p.deleteAs?.icon ?? 'delete', p.deleteAs?.label ?? 'Delete block', p.onDelete, { destructive: true, disabled: !p.canDelete }) },
    ),
  }
}

/** Groups in order, `'divider'` between one and the next. */
function withDividers(groups: MenuGroup[]): Array<BlockMenuEntry | 'divider'> {
  return groups.flatMap((group, i) => (i === 0 ? group : ['divider' as const, ...group]))
}

/**
 * A block's menu entries, in order, `'divider'` between the groups: the one
 * list the right-click menu draws and the palette and `/` read (K1,
 * docs/plans/command-palette.md), so an entry added here reaches all three.
 * The menu draws it in parts (`blockMenuLayout`); the order is the same.
 */
export function blockMenuEntries(p: EntryProps): Array<BlockMenuEntry | 'divider'> {
  const { lead, change, see, end } = blockMenuLayout(p)
  return withDividers([...lead, ...change, ...see, ...end])
}

// Floating menu shown on right-click of a block row. Wraps the generic
// ContextMenu primitive so positioning, outside-click, and Escape are
// handled uniformly across the app.
//
// It draws in two columns when the block has entries on both sides (backlog
// #1625): what changes it on the left, where to see it on the right, each
// entry in the same column every time. What is under the pointer leads
// across both, and the surface's own entries and Delete close across both.
export function BlockContextMenu({ x, y, onClose, ...entryProps }: BlockContextMenuProps) {
  const { lead, change, see, end } = blockMenuLayout(entryProps)
  const rows = (groups: MenuGroup[]) =>
    withDividers(groups).map((entry, i) =>
      entry === 'divider' ? <Divider key={`divider-${i}`} /> : <EntryRow key={entry.id} entry={entry} onClose={onClose} />,
    )
  const body: Array<{ part: string; node: ReactNode }> = []
  if (lead.length > 0) body.push({ part: 'lead', node: rows(lead) })
  if (change.length > 0 && see.length > 0) {
    body.push({
      part: 'columns',
      node: (
        <div className="block-context-menu-columns">
          <div className="block-context-menu-column">{rows(change)}</div>
          <div className="block-context-menu-column">{rows(see)}</div>
        </div>
      ),
    })
  } else if (change.length + see.length > 0) {
    body.push({ part: 'list', node: rows([...change, ...see]) })
  }
  if (end.length > 0) body.push({ part: 'end', node: rows(end) })
  return (
    <ContextMenu x={x} y={y} onClose={onClose} className="block-context-menu">
      {body.map(({ part, node }, i) => (
        <Fragment key={part}>
          {i > 0 && <Divider />}
          {node}
        </Fragment>
      ))}
    </ContextMenu>
  )
}

function Divider() {
  return <div className="block-context-menu-divider" />
}

/** One entry; its shortcut is its key, as the palette lists it, or the modifier a click takes to open a node elsewhere (2026-11-19). */
function EntryRow({ entry, onClose }: { entry: BlockMenuEntry; onClose: () => void }) {
  const keys = entry.keys ?? entry.clickKeys
  return (
    <MenuEntry
      icon={entry.icon}
      filled={entry.filled}
      destructive={entry.destructive}
      disabled={entry.disabled}
      shortcut={keys === undefined ? undefined : formatKeys(keys)}
      onRun={() => {
        entry.run()
        onClose()
      }}
    >
      {entry.content ?? entry.label}
    </MenuEntry>
  )
}
