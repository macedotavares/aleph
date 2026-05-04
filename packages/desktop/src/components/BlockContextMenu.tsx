import { ContextMenu } from './ContextMenu.js'

interface BlockContextMenuProps {
  x: number
  y: number
  onClose: () => void
  // Optional — when omitted, the entry is hidden (e.g. value blocks that
  // don't expose a tag-input affordance).
  onAddTag?: (() => void) | undefined
  // Disabled when the block is protected (Root, Library, Days, Properties).
  canDelete: boolean
  onDelete: () => void
  // "Turn into" submenu entries. Currently the only entry is Search node;
  // future block kinds can extend the array.
  onTurnIntoSearch?: (() => void) | undefined
  // Already a search node — toggle back to a plain block.
  onTurnIntoPlain?: (() => void) | undefined
}

// Floating menu shown on right-click of a block row. Wraps the generic
// ContextMenu primitive so positioning, outside-click, and Escape are
// handled uniformly across the app.
export function BlockContextMenu({
  x,
  y,
  onClose,
  onAddTag,
  canDelete,
  onDelete,
  onTurnIntoSearch,
  onTurnIntoPlain,
}: BlockContextMenuProps) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose} className="block-context-menu">
      {onAddTag && (
        <>
          <button
            className="block-context-menu-item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onAddTag()
              onClose()
            }}
          >
            <span className="block-context-menu-label">Add tag</span>
          </button>
          <div className="block-context-menu-divider" />
        </>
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
      {(['Complete', 'Duplicate'] as const).map((label) => (
        <button
          key={label}
          className="block-context-menu-item"
          disabled
          onMouseDown={(e) => e.preventDefault()}
        >
          <span className="block-context-menu-label">{label}</span>
        </button>
      ))}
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
        <span className="block-context-menu-label">Delete block</span>
      </button>
    </ContextMenu>
  )
}
