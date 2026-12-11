import { TagName } from './TagName.js'
import { useCallback, useState } from 'react'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { formatPropertyName } from '../lib/property-display.js'
import { recordAddToTagFields, recordPromoteAdhocKey } from '../services/history/index.js'
import { ContextMenu } from './ContextMenu.js'

/**
 * The key cell of an ad-hoc property: a drawer key no definition backs.
 *
 * A documented exception to CLAUDE.md §10. Every other key cell renders the
 * property's definition through `OutlineItem`, the row primitive; an ad-hoc
 * key has no block to render. It is the key's text, a quiet "ad hoc" word
 * saying why it looks different, and the two things the user can do about
 * it — give it a definition, or add it straight to one of the block's tags.
 * docs/plans/tag-property-creation.md, flows F5 and F6.
 */
export function AdhocKeyCell({
  keyName,
  tags,
  settingsKey,
}: {
  keyName: string
  tags: string[]
  /** The collapse key of a definition's settings in this table (`fieldSettingsCollapseKey`). */
  settingsKey: (definitionId: string) => string
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const { ensureExpanded } = useCollapseContext()

  const open = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY })
  }, [])

  const turnIntoProperty = useCallback(async () => {
    const receipt = await recordPromoteAdhocKey(keyName)
    // A new property's first question is its type, asked in this table.
    if (receipt.definitionCreated) ensureExpanded(settingsKey(receipt.definitionId))
  }, [keyName, ensureExpanded, settingsKey])

  return (
    <span className="property-table-key-adhoc" onContextMenu={open}>
      <span className="property-table-key-name">{formatPropertyName(keyName)}</span>
      <button
        type="button"
        className="binding-required-word"
        title="No property has this name yet. Click to turn it into one."
        onMouseDown={(e) => { e.stopPropagation() }}
        onClick={open}
      >
        ad hoc
      </button>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => { setMenu(null) }} className="block-context-menu">
          <button
            className="block-context-menu-item"
            onMouseDown={(e) => { e.preventDefault() }}
            onClick={() => { setMenu(null); void turnIntoProperty() }}
          >
            <span className="block-context-menu-label">Turn into property</span>
          </button>
          {tags.map((tag) => (
            <button
              key={tag}
              className="block-context-menu-item"
              onMouseDown={(e) => { e.preventDefault() }}
              onClick={() => { setMenu(null); void recordAddToTagFields(tag, { adhocKey: keyName }) }}
            >
              <span className="block-context-menu-label">Add to <TagName tag={tag} /> fields</span>
            </button>
          ))}
        </ContextMenu>
      )}
    </span>
  )
}
