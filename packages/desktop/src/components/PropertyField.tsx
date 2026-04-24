import { useCallback, useRef } from 'react'
import type { BlockProperty, PropertyValue } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { PropertyValueOutlineItem } from './PropertyValueOutlineItem.js'

interface PropertyFieldProps {
  property: BlockProperty
  onAddValue: (propertyId: string, value: string, refBlockId: string | null) => Promise<PropertyValue>
  onRemoveValue: (valueId: string, propertyId: string) => void
  onReorderValues: (propertyId: string, valueIds: string[]) => void
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function PropertyField({
  property,
  onAddValue,
  onRemoveValue,
  onReorderValues,
  onHoist,
  ancestorIds,
}: PropertyFieldProps) {
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()
  const isCreating = useRef(false)

  const canAddMore = property.propertyMulti || property.values.length === 0

  const handlePlaceholderClick = useCallback(async () => {
    if (isCreating.current) return
    isCreating.current = true
    try {
      const newBlock = await localDataService.createBlock(
        '',
        null,
        LIBRARY_BLOCK_ID,
        generateKeyBetween(null, null),
      )
      await onAddValue(property.id, '', newBlock.block.id)
      bump()
      ctx.requestFocus(newBlock.block.id)
    } finally {
      requestAnimationFrame(() => { isCreating.current = false })
    }
  }, [property.id, onAddValue, bump, ctx])

  return (
    <div className="property-field-values">
      {property.values.map((v, i) => (
        <PropertyValueOutlineItem
          key={v.id}
          value={v}
          propertyId={property.id}
          propertyType={property.propertyType}
          propertyMulti={property.propertyMulti}
          siblingValues={property.values}
          selfIndex={i}
          onAddValue={onAddValue}
          onRemoveValue={onRemoveValue}
          onReorderValues={onReorderValues}
          onHoist={onHoist}
          ancestorIds={ancestorIds}
        />
      ))}
      {canAddMore && (
        <div className="outline-item">
          <div className="outline-item-row property-placeholder-row" onClick={handlePlaceholderClick}>
            <span className="outline-item-toggle">
              <span className="outline-item-bullet property-placeholder-bullet">
                <svg width="10" height="10" viewBox="0 0 10 10">
                  <circle cx="5" cy="5" r="4" fill="currentColor"/>
                </svg>
              </span>
            </span>
            <span className="property-placeholder-text">empty</span>
          </div>
        </div>
      )}
    </div>
  )
}
