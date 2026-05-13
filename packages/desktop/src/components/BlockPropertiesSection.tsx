import { useMemo } from 'react'
import { PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useChildren } from '../hooks/useChildren.js'
import { useTags } from '../hooks/useTags.js'
import { useTagSchemas } from '../hooks/useTagSchemas.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { OutlineItem } from './OutlineItem.js'
import { PropertyField } from './PropertyField.js'
import { DashedAddButton } from './buttons/DashedAddButton.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { formatPropertyName } from '../lib/property-display.js'

export interface BlockPropertiesSectionProps {
  blockId: string
  // When the same block appears more than once in a tree (cloned blocks
  // in the main outliner, repeated entries in the references panel),
  // the collapse state must be per-occurrence, not per-block. Pass the
  // surrounding placement id for that. Omitted for views with at most
  // one occurrence (e.g. the hoisted-block header).
  placementId?: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function BlockPropertiesSection({ blockId, placementId, onHoist, ancestorIds }: BlockPropertiesSectionProps) {
  const { properties, addValue, removeValue, reorderValues, removeProperty, addProperty } = useBlockProperties(blockId)
  const collapseKey = placementId ? `${blockId}:${placementId}:props` : `${blockId}:props`
  const { collapsed, toggle } = useBlockCollapse(collapseKey)
  // Property defs as real blocks under the Properties anchor — used to
  // render each property *name* as an OutlineItem in the key cell, so
  // right-click → context menu, hoist via bullet, decorations
  // (TypeChip / MultiFlag / OptionsCount), etc. all work without
  // bespoke UI. Falls back to a plain label if the def block can't be
  // resolved (e.g. trashed-but-not-yet-filtered orphan).
  const { items: propertyDefBlocks } = useChildren(PROPERTIES_BLOCK_ID)
  const defBlocksById = useMemo(
    () => new Map(propertyDefBlocks.map(b => [b.block.id, b])),
    [propertyDefBlocks],
  )

  // Tray of schema-defined-but-not-currently-attached properties: when
  // the user removes a tag-bound property from a tagged block, it
  // re-surfaces here as a `+ Property` button. Click reseeds the row
  // (empty) via add_block_property. The set is the union of the
  // block's tags' schemas, minus the property defs already attached.
  const { tags } = useTags(blockId)
  const { schemas: tagSchemas } = useTagSchemas(tags)
  const { definitions } = usePropertyDefinitions()
  const trayDefs = useMemo(() => {
    const attached = new Set(properties.map((p) => p.propertyId))
    const schemaIds = new Set<string>()
    for (const ids of tagSchemas.values()) {
      for (const id of ids) schemaIds.add(id)
    }
    return definitions
      .filter((d) => schemaIds.has(d.id) && !attached.has(d.id))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [properties, tagSchemas, definitions])

  const visible = properties.filter(p => p.source === 'tag' || p.values.length > 0)
  if (visible.length === 0 && trayDefs.length === 0) return null
  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Properties" />
      {!collapsed && (
        <div className="outline-item-children">
          {trayDefs.length > 0 && (
            <div className="property-tray dashed-add-row">
              {trayDefs.map((def) => (
                <DashedAddButton
                  key={def.id}
                  onClick={() => { void addProperty(def.id) }}
                  title={`Add ${formatPropertyName(def.name)} back to this block`}
                >
                  + {formatPropertyName(def.name)}
                </DashedAddButton>
              ))}
            </div>
          )}
          <div className="property-table">
            {visible.map((p) => {
              const defBlock = defBlocksById.get(p.propertyId)
              return (
                <div key={p.id} className="property-table-row">
                  <div className="property-table-key">
                    {p.source === 'trashed' && (
                      <span
                        className="material-symbols-rounded property-table-key-trashed"
                        aria-label="No longer in tag schema"
                        title="No longer in tag schema"
                      >
                        delete
                      </span>
                    )}
                    {defBlock ? (
                      <OutlineItem
                        item={defBlock}
                        parentBlockId={PROPERTIES_BLOCK_ID}
                        grandparentBlockId={null}
                        siblings={propertyDefBlocks}
                        selfIndex={propertyDefBlocks.findIndex(b => b.block.id === defBlock.block.id)}
                        ancestorIds={[PROPERTIES_BLOCK_ID]}
                        onHoist={onHoist}
                        calendarMeta={null}
                        informational
                      />
                    ) : (
                      <span className="property-table-key-name">{formatPropertyName(p.key)}</span>
                    )}
                  </div>
                  <div className="property-table-values">
                    <PropertyField
                      property={p}
                      onAddValue={addValue}
                      onRemoveValue={removeValue}
                      onReorderValues={reorderValues}
                      onHoist={onHoist}
                      ancestorIds={ancestorIds}
                    />
                  </div>
                  <RemoveButton
                    onClick={() => { void removeProperty(p.propertyId) }}
                    title={`Remove ${formatPropertyName(p.key)} from block`}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
