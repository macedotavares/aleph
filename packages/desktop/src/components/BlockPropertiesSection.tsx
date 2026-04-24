import type { PrimitiveType } from '@aleph/shared'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { BlockRowShell } from './BlockRowShell.js'
import { PropertyField } from './PropertyField.js'

const TYPE_ICONS: Record<PrimitiveType, string> = {
  text: '✏️',      // pencil
  date: '📅',      // calendar
  number: '#',
  url: '🔗',       // link
  boolean: '☑️',   // checkbox
  image: '🖼️', // framed picture
  location: '🌍',  // globe
  file: '📁',      // folder
}

export interface BlockPropertiesSectionProps {
  blockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function BlockPropertiesSection({ blockId, onHoist, ancestorIds }: BlockPropertiesSectionProps) {
  const { properties, addValue, removeValue, reorderValues } = useBlockProperties(blockId)
  const { collapsed, toggle } = useBlockCollapse(`${blockId}:props`)
  const visible = properties.filter(p => p.source === 'tag' || p.values.length > 0)
  if (visible.length === 0) return null
  return (
    <BlockRowShell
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
                <span className="property-type-icon">{TYPE_ICONS[p.propertyType as PrimitiveType] || TYPE_ICONS.text}</span>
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
