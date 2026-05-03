import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { PropertyField } from './PropertyField.js'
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
  const { properties, addValue, removeValue, reorderValues } = useBlockProperties(blockId)
  const collapseKey = placementId ? `${blockId}:${placementId}:props` : `${blockId}:props`
  const { collapsed, toggle } = useBlockCollapse(collapseKey)
  const visible = properties.filter(p => p.source === 'tag' || p.values.length > 0)
  if (visible.length === 0) return null
  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Properties" />
      {!collapsed && (
        <div className="outline-item-children">
          <div className="property-table">
            {visible.map((p) => (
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
                  <span className="property-table-key-name">{formatPropertyName(p.key)}</span>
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
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
