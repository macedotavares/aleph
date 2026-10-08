import { ContextMenu } from './ContextMenu.js'

/** An entry a surface adds to a row's menu (`OutlineItem`'s `menuExtras`). */
export interface MenuExtra {
  label: string
  onSelect: () => void
}

interface BlockContextMenuProps {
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
  // "Turn into" submenu entries. Currently the only entry is Search node;
  // future block kinds can extend the array.
  onTurnIntoSearch?: (() => void) | undefined
  // Already a search node or a trail — toggle back to a plain block.
  onTurnIntoPlain?: (() => void) | undefined
  // A plain row into a trail (TR1): its children become its stops.
  onTurnIntoTrail?: (() => void) | undefined
  // A row on a tag page that can become the tag's Fields or Template.
  onTurnIntoFields?: (() => void) | undefined
  onTurnIntoTemplate?: (() => void) | undefined
  // Code blocks (C3): a plain row into one; a code block's language, and
  // the block back into rows.
  onTurnIntoCode?: (() => void) | undefined
  onTurnIntoText?: (() => void) | undefined
  onPickLanguage?: (() => void) | undefined
  // Pin or unpin to the sidebar. Mutually exclusive — caller passes
  // whichever matches the current pin state. Hidden for anchor blocks.
  onPin?: (() => void) | undefined
  onUnpin?: (() => void) | undefined
  // Open the Graph view focused on this block. Hidden for anchor blocks
  // and transient placeholder rows that have no persistent identity.
  onShowInGraph?: (() => void) | undefined
  onShowHistory?: (() => void) | undefined
  /** Duplicate: the row, or the selection's rows when `batchCount` says so (Cmd+D). */
  onDuplicate?: (() => void) | undefined
  // Open the `move to…` picker. Hidden for rows with no placement of their
  // own (a property value) and for protected blocks.
  onMoveTo?: (() => void) | undefined
  // Opened on a row of a multi-selection: how many blocks Move to… takes.
  batchCount?: number | undefined
  // Right-clicked on an inline link pill: edit that link's label.
  onEditLinkLabel?: (() => void) | undefined
  extraItems?: MenuExtra[] | undefined
}

// Floating menu shown on right-click of a block row. Wraps the generic
// ContextMenu primitive so positioning, outside-click, and Escape are
// handled uniformly across the app.
export function BlockContextMenu({
  x,
  y,
  onClose,
  onAddTag,
  addTagMultiCount,
  onEditNote,
  onAttachFile,
  hasNote,
  onOtherNames,
  onToggleCheckbox,
  hasCheckbox,
  canDelete,
  onDelete,
  deleteLabel,
  onTurnIntoSearch,
  onTurnIntoPlain,
  onTurnIntoTrail,
  onTurnIntoFields,
  onTurnIntoTemplate,
  onTurnIntoCode,
  onTurnIntoText,
  onPickLanguage,
  onPin,
  onUnpin,
  onShowInGraph,
  onShowHistory,
  onDuplicate,
  onMoveTo,
  batchCount,
  onEditLinkLabel,
  extraItems,
}: BlockContextMenuProps) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose} className="block-context-menu">
      {onEditLinkLabel && (
        <>
          <button
            className="block-context-menu-item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onEditLinkLabel()
              onClose()
            }}
          >
            <span className="block-context-menu-label">Edit label</span>
          </button>
          <div className="block-context-menu-divider" />
        </>
      )}
      {(onAddTag || onEditNote || onOtherNames || onAttachFile || onToggleCheckbox) && (
        <>
          {onAddTag && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onAddTag()
                onClose()
              }}
            >
              <span className="block-context-menu-label">
                {addTagMultiCount && addTagMultiCount > 1
                  ? `Add tag to ${addTagMultiCount} blocks`
                  : 'Add tag'}
              </span>
            </button>
          )}
          {onEditNote && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onEditNote()
                onClose()
              }}
            >
              <span className="block-context-menu-label">{hasNote ? 'Edit note' : 'Add note'}</span>
            </button>
          )}
          {onOtherNames && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onOtherNames()
                onClose()
              }}
            >
              <span className="block-context-menu-label">Other names…</span>
            </button>
          )}
          {onAttachFile && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onAttachFile()
                onClose()
              }}
            >
              <span className="block-context-menu-label">Attach file…</span>
            </button>
          )}
          {onToggleCheckbox && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onToggleCheckbox()
                onClose()
              }}
            >
              <span className="block-context-menu-label">{hasCheckbox ? 'Remove checkbox' : 'Add checkbox'}</span>
            </button>
          )}
          <div className="block-context-menu-divider" />
        </>
      )}
      {onMoveTo && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onMoveTo()
            onClose()
          }}
        >
          <span className="block-context-menu-label">
            {batchCount && batchCount > 1 ? `Move ${batchCount} blocks to…` : 'Move to…'}
          </span>
        </button>
      )}
      {onPin && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onPin()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Pin to sidebar</span>
        </button>
      )}
      {onUnpin && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onUnpin()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Unpin from sidebar</span>
        </button>
      )}
      {onTurnIntoSearch && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoSearch()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into search node</span>
        </button>
      )}
      {onTurnIntoTrail && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoTrail()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into trail</span>
        </button>
      )}
      {onTurnIntoPlain && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoPlain()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into plain block</span>
        </button>
      )}
      {onPickLanguage && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onPickLanguage()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Language…</span>
        </button>
      )}
      {onTurnIntoCode && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoCode()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into code block</span>
        </button>
      )}
      {onTurnIntoText && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoText()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into text</span>
        </button>
      )}
      {onTurnIntoFields && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoFields()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into Fields</span>
        </button>
      )}
      {onTurnIntoTemplate && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTurnIntoTemplate()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Turn into Template</span>
        </button>
      )}
      {extraItems?.map((extra) => (
        <button
          key={extra.label}
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            extra.onSelect()
            onClose()
          }}
        >
          <span className="block-context-menu-label">{extra.label}</span>
        </button>
      ))}
      {onShowInGraph && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onShowInGraph()
            onClose()
          }}
        >
          <span className="block-context-menu-label">Show in graph</span>
        </button>
      )}
      {onShowHistory && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onShowHistory()
            onClose()
          }}
        >
          <span className="block-context-menu-label">History</span>
        </button>
      )}
      {onDuplicate && (
        <button
          className="block-context-menu-item"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onDuplicate()
            onClose()
          }}
        >
          <span className="block-context-menu-label">
            {batchCount !== undefined && batchCount > 1 ? `Duplicate ${batchCount} blocks` : 'Duplicate'}
          </span>
        </button>
      )}
      <div className="block-context-menu-divider" />
      <button
        className="block-context-menu-item destructive"
        disabled={!canDelete}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!canDelete) return
          onDelete()
          onClose()
        }}
      >
        <span className="block-context-menu-label">{deleteLabel ?? 'Delete block'}</span>
      </button>
    </ContextMenu>
  )
}
