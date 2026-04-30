import { useCallback, useRef } from 'react'
import type { BlockProperty, PropertyValue } from '@aleph/shared'
import { generateKeyBetween } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { PropertyValueOutlineItem } from './PropertyValueOutlineItem.js'
import { AddBlockRow } from './AddBlockRow.js'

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

  const handleAddValue = useCallback(async () => {
    if (isCreating.current) return
    isCreating.current = true
    try {
      // Property-value blocks are orphan by design — no parent placement
      // means no Library outline entry and no clone bullet. The block
      // exists only as the prop@ reference in the holder's drawer.
      const newBlock = await localDataService.createBlock(
        '',
        null,
        null,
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
        // Key includes refBlockId so the row remounts when the value is
        // retargeted (e.g. sole-link → clone conversion via
        // rebindPropertyValueRef). useBlockEditor seeds editor content on
        // mount only, so without the remount the editor would keep showing
        // the old orphan's pill instead of the canonical block's content.
        <PropertyValueOutlineItem
          key={`${v.id}:${v.refBlockId ?? ''}`}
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
      {canAddMore && <AddBlockRow onAdd={handleAddValue} />}
    </div>
  )
}
