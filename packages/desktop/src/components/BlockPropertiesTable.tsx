import type { PrimitiveType } from '@aleph/shared'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { PropertyField } from './PropertyField.js'

const TYPE_ICONS: Record<PrimitiveType, string> = {
  text: '\u270F\uFE0F',      // pencil
  date: '\uD83D\uDCC5',      // calendar
  number: '#',
  url: '\uD83D\uDD17',       // link
  boolean: '\u2611\uFE0F',   // checkbox
  image: '\uD83D\uDDBC\uFE0F', // framed picture
  location: '\uD83C\uDF0D',  // globe
  file: '\uD83D\uDCC1',      // folder
}

export interface BlockPropertiesTableProps {
  blockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function BlockPropertiesTable({ blockId, onHoist, ancestorIds }: BlockPropertiesTableProps) {
  const { properties, addValue, removeValue, reorderValues } = useBlockProperties(blockId)
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const collapseKey = `${blockId}:props`
  const collapsed = isCollapsed(collapseKey)
  const visible = properties.filter(p => p.source === 'tag' || p.values.length > 0)
  if (visible.length === 0) return null
  return (
    <div className="outline-item">
      <div className="outline-item-row">
        {/* empty actions slot — keeps alignment with sibling blocks */}
        <div className="outline-item-actions" />
        <span className="outline-item-toggle">
          <button
            className="property-table-toggle"
            onClick={() => toggleCollapsed(collapseKey)}
          >
            {collapsed ? '\u25B6' : '\u25BC'}
          </button>
        </span>
        <button
          className="property-table-toggle"
          onClick={() => toggleCollapsed(collapseKey)}
        >
          Properties
        </button>
      </div>
      {!collapsed && (
        <div className="outline-item-children">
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
        </div>
      )}
    </div>
  )
}
