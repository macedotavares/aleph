import { formatPropertyName } from '@aleph/shared'
import { TagName } from './TagName.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { recordAddToTagFields, recordPromoteAdhocKey } from '../services/history/index.js'
import { ContextMenu } from './ContextMenu.js'
import { MenuEntry } from './MenuEntry.js'
import { BlockBullet } from './BlockBullet.js'
import { BlockRowShell } from './BlockRowShell.js'

function noop(): void {
  /* the bullet takes no press */
}

/**
 * The key cell of an ad-hoc property: a drawer key no definition backs.
 *
 * A documented exception to CLAUDE.md §10. Every other key cell renders the
 * property's definition through `OutlineItem`, the row primitive; an ad-hoc
 * key has no block to render. It draws through the row's layout shell with an
 * inert bullet, so its name carries one as every property's does, with a
 * right-click menu to take it off the block, give it a definition, or add it
 * to one of the block's tags.
 * docs/plans/tag-property-creation.md, flows F5 and F6.
 */
export function AdhocKeyCell({
  keyName,
  tags,
  settingsKey,
  onRemove,
}: {
  keyName: string
  tags: string[]
  /** The collapse key of a definition's settings in this table (`fieldSettingsCollapseKey`). */
  settingsKey: (definitionId: string) => string
  /** Take the field off this block: its row and values go; one undo steps back. */
  onRemove: () => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [selected, setSelected] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(false)
      if (e.key !== 'Backspace' && e.key !== 'Delete') return
      e.preventDefault()
      e.stopPropagation()
      setSelected(false)
      onRemove()
    }
    const onDown = (e: MouseEvent) => {
      if (!rowRef.current?.contains(e.target as Node)) setSelected(false)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown, true)
    }
  }, [selected, onRemove])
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
    <div ref={rowRef} className="property-table-key-adhoc" onContextMenu={open}>
      <BlockRowShell
        // The bullet every property name carries; the key has no block, so it takes no press.
        bullet={<BlockBullet inert glyph="dot" hasHiddenContent={false} collapsed={false} onToggleCollapse={noop} onHoist={noop} />}
        content={
          <div className="block-editor-input">
            <span
              className="property-table-key-name"
              data-selected={selected ? '' : undefined}
              // The name takes a click as a selection; Backspace or Delete then takes the field off (as on a defined property's name).
              onMouseDown={(e) => { e.stopPropagation(); setSelected(true) }}
            >
              {formatPropertyName(keyName)}
            </span>
          </div>
        }
      />
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => { setMenu(null) }} className="block-context-menu">
          <MenuEntry
            icon="text_field"
            onRun={() => { setMenu(null); void turnIntoProperty() }}
          >
            Turn into property
          </MenuEntry>
          <MenuEntry
            icon="dismiss"
            onRun={() => { setMenu(null); onRemove() }}
          >
            Remove from this block
          </MenuEntry>
          {tags.map((tag) => (
            <MenuEntry
              key={tag}
              icon="tag_add"
              onRun={() => { setMenu(null); void recordAddToTagFields(tag, { adhocKey: keyName }) }}
            >
              Add to <TagName tag={tag} /> properties
            </MenuEntry>
          ))}
        </ContextMenu>
      )}
    </div>
  )
}
