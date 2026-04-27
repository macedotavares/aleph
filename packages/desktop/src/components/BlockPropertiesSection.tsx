import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { BlockRowShell } from './BlockRowShell.js'
import { PropertyField } from './PropertyField.js'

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
    <BlockRowShell
      itemClassName="block-properties-item"
      actions={null}
      bullet={
        <span className="outline-item-toggle">
          <button className="property-table-toggle" onClick={toggle}>
            {collapsed ? '▶' : '▼'}
          </button>
        </span>
      }
      content={
        <button className="property-table-toggle" onClick={toggle}>
          Properties
        </button>
      }
      collapsed={collapsed}
      below={
        <div className="property-table">
          {visible.map((p) => (
            <div key={p.id} className="property-table-row">
              <div className="property-table-key">
                <span className="property-table-key-name">{p.key}</span>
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
      }
    />
  )
}
