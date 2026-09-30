import { useCallback, useMemo, useRef } from 'react'
import type { BlockProperty } from '@aleph/shared'
import { PROPERTIES_BLOCK_ID, displayTagName } from '@aleph/shared'
import { focusRowEdge, rowFocusable, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useChildren } from '../hooks/useChildren.js'
import { useTags } from '../hooks/useTags.js'
import { useTagSchemas } from '../hooks/useTagSchemas.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { OutlineItem } from './OutlineItem.js'
import { PropertyField } from './PropertyField.js'
import { DashedAddButton } from './buttons/DashedAddButton.js'
import { AdhocKeyCell } from './AdhocKeyCell.js'
import { recordAddToTagFields } from '../services/history/index.js'
import { listingRow } from '../lib/decoration.js'
import { formatPropertyName } from '../lib/property-display.js'
import { fieldFocusKey, propertiesCollapseKey } from '../lib/property-keys.js'
import { Icon } from './Icon.js'

export interface BlockPropertiesSectionProps {
  blockId: string
  // When the same block appears more than once in a tree (cloned blocks
  // in the main outliner, repeated entries in the references panel),
  // the collapse state must be per-occurrence, not per-block. Pass the
  // surrounding placement id for that. Omitted for views with at most
  // one occurrence (e.g. the hoisted-block header).
  placementId?: string | undefined
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function BlockPropertiesSection({ blockId, placementId, onHoist, ancestorIds }: BlockPropertiesSectionProps) {
  const { properties, addValue, removeValue, reorderValues, removeProperty, addProperty } = useBlockProperties(blockId)
  const { collapsed, toggle } = useBlockCollapse(propertiesCollapseKey(blockId, placementId))
  // Property defs as real blocks under the Properties anchor — used to
  // render each property *name* as a read-only clone pill in the key
  // cell that points at the def. Falls back to a plain label if the
  // def block can't be resolved (e.g. trashed-but-not-yet-filtered
  // orphan).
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

  // Keep every attached row visible — even when its last value is cleared.
  // The property only leaves the table when the user explicitly detaches
  // its key pill (which calls `removeProperty`). Trashed (orphaned-from-
  // schema) rows still vanish once empty since they have no def to drive.
  const visible = properties.filter(p => p.source !== 'trashed' || p.values.length > 0)

  // From a field's name to its value, as → or Tab moves along a table row:
  // the caret lands at the start of the first value, or on the + row of an
  // empty field, where typing starts one. Found by value id within this
  // row, since a value's block can render elsewhere too.
  const ctx = useOutlinerContext()
  const valueCells = useRef(new Map<string, HTMLDivElement>())
  const nameCells = useRef(new Map<string, HTMLDivElement>())
  const toValue = useCallback((p: BlockProperty) => {
    const first = p.values[0]
    const row = first ? valueCells.current.get(p.id)?.querySelector(`[data-property-value-id="${first.id}"]`) : null
    const target = row ? rowFocusable(row) : null
    if (target) focusRowEdge(target, 'left')
    else if (p.propertyId !== null) ctx.requestFocus(fieldFocusKey(p.blockId, placementId, p.propertyId))
  }, [ctx, placementId])
  // And back: ← at the start of a value, or Shift+Tab, selects the name.
  const toName = useCallback((p: BlockProperty) => {
    nameCells.current.get(p.id)?.querySelector<HTMLDivElement>('[data-pill-widget]')?.focus()
  }, [])

  if (visible.length === 0 && trayDefs.length === 0) return null
  return (
    <div className="outline-item block-properties-item">
      <DisclosureToggle expanded={!collapsed} onToggle={toggle} label="Properties" />
      <CollapsibleBody open={!collapsed} className="outline-item-children outline-item-children--fade">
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
              const propertyId = p.propertyId
              const defBlock = propertyId === null ? undefined : defBlocksById.get(propertyId)
              // F6: the block's tags that do not bind this property yet.
              const unbindingTags =
                propertyId === null ? [] : tags.filter(t => !(tagSchemas.get(t)?.has(propertyId) ?? false))
              return (
                <div key={p.id} className="property-table-row">
                  <div
                    className="property-table-key"
                    ref={(el) => { if (el) nameCells.current.set(p.id, el); else nameCells.current.delete(p.id) }}
                  >
                    {p.source === 'trashed' && (
                      <span
                        className="property-table-key-trashed"
                        role="img"
                        aria-label="No longer in tag schema"
                        title="No longer in tag schema"
                      >
                        <Icon name="delete" size={16} />
                      </span>
                    )}
                    {defBlock ? (
                      // Property name renders as the property-def block in
                      // read-only clone-pill mode — same bullet + chip + row
                      // chrome as any other clone elsewhere in the app
                      // (rule §10). `asClonePill` forces the pill visual
                      // regardless of the def's actual rendering count, and
                      // routes Backspace/Delete-on-selected to remove the
                      // property from this block. For tag-bound props the
                      // detached def re-surfaces in the dashed-pill tray
                      // above. The listing capabilities keep the row from
                      // dragging or indenting.
                      //
                      // `editors: true` is the exception, and it was wrong
                      // before: this pane renders the definition's real
                      // children (its `Options` container shows here), so
                      // suppressing only the SYNTHESISED rows meant a
                      // definition expanded to show some of its subtree and
                      // not the rest. The original reasoning — "the user is
                      // entering a value, not configuring the field" — was
                      // aimed at right-aligned chips, which were always
                      // visible. Settings are rows behind a collapse now, so
                      // they cost nothing until the user opens the row, and
                      // then they are what the user opened it for.
                      <OutlineItem
                        item={defBlock}
                        parentBlockId={PROPERTIES_BLOCK_ID}
                        grandparentBlockId={null}
                        siblings={propertyDefBlocks}
                        selfIndex={propertyDefBlocks.findIndex(b => b.block.id === defBlock.block.id)}
                        ancestorIds={[PROPERTIES_BLOCK_ID]}
                        onHoist={onHoist}
                        calendarMeta={null}
                        // A key cell names the property; its note would crowd
                        // the table. The definition's note shows on its page.
                        decorationOverrides={{ ...listingRow({ editors: true }), notes: false, referenceCount: false }}
                        asClonePill
                        onDetachOverride={() => { void removeProperty(defBlock.block.id) }}
                        // Cmd+Shift+Backspace and the menu's Delete mean the same as
                        // the pill's Backspace here: take the property off this
                        // block. They used to fall through to the tree default
                        // and delete the definition itself.
                        rowGestures={{
                          onDelete: () => { void removeProperty(defBlock.block.id) },
                          deleteLabel: 'Remove from this block',
                          onNextCell: () => toValue(p),
                        }}
                        menuExtras={unbindingTags.map(tag => ({
                          label: `Add to #${displayTagName(tag)} fields`,
                          onSelect: () => { void recordAddToTagFields(tag, { propertyId: defBlock.block.id }) },
                        }))}
                      />
                    ) : propertyId === null ? (
                      <AdhocKeyCell keyName={p.key} tags={tags} />
                    ) : (
                      <span className="property-table-key-name">{formatPropertyName(p.key)}</span>
                    )}
                  </div>
                  <div
                    className="property-table-values"
                    ref={(el) => { if (el) valueCells.current.set(p.id, el); else valueCells.current.delete(p.id) }}
                  >
                    <PropertyField
                      property={p}
                      placementId={placementId}
                      // The definition's note: help text in an empty cell.
                      helpText={defBlock?.block.note}
                      onAddValue={addValue}
                      onRemoveValue={removeValue}
                      onReorderValues={reorderValues}
                      onHoist={onHoist}
                      ancestorIds={ancestorIds}
                      onToName={defBlock ? () => toName(p) : undefined}
                    />
                  </div>
                </div>
              )
            })}
          </div>
      </CollapsibleBody>
    </div>
  )
}
