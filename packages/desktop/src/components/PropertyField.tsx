import { useCallback } from 'react'
import type { BlockProperty, PropertyValue } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { PropertyValueOutlineItem } from './PropertyValueOutlineItem.js'

interface PropertyFieldProps {
  property: BlockProperty
  onAddValue: (propertyId: string, value: string, refBlockId: string | null) => Promise<PropertyValue>
  onRemoveValue: (valueId: string, propertyId: string) => void
  onReorderValues: (propertyId: string, valueIds: string[]) => void
  onHoist: (blockId: string, ancestorIds: string[]) => void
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

  const canAddMore = property.propertyMulti || property.values.length === 0

  const handleAddValue = useCallback(async () => {
    const newBlock = await localDataService.createBlock(
      '',
      null,
      LIBRARY_BLOCK_ID,
      generateKeyBetween(null, null),
    )
    await onAddValue(property.id, '', newBlock.block.id)
    bump()
  }, [property.id, onAddValue, bump])

  return (
    <div className="property-field-values">
      {property.values.map((v, i) => (
        <PropertyValueOutlineItem
          key={v.id}
          value={v}
          propertyId={property.id}
          propertyType={property.propertyType}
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
        <button
          className="property-field-add"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleAddValue}
          aria-label={`Add ${property.key} value`}
        >
          +
        </button>
      )}
    </div>
  )
}
