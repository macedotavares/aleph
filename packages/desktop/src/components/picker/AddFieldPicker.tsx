import { createFieldProperty, loadAddableFields } from '../../hooks/useAddedFields.js'
import { PropertyNamePicker } from './PropertyNamePicker.js'

/**
 * Add property… (docs/plans/ad-hoc-keys.md, backlog #3): the one list of
 * property names (`PropertyNamePicker`), less the fields the node already has
 * (shown, in its tray, or given by hand and still empty). A new name makes a
 * Text property, as naming a new field in a tag's Fields does (the user's
 * answer of 2026-12-20). `onAdd` gets the property's id.
 */
export function AddFieldPicker({
  anchorEl,
  trigger,
  blockId,
  onAdd,
  onClose,
}: {
  anchorEl: HTMLElement | null
  trigger?: HTMLElement | null
  /** The node the field goes on. */
  blockId: string
  onAdd: (propertyId: string) => void
  onClose: () => void
}) {
  return (
    <PropertyNamePicker
      anchorEl={anchorEl}
      trigger={trigger ?? null}
      load={() => loadAddableFields(blockId)}
      placeholder="Add property…"
      emptyText="No properties match."
      onPick={(pick) => {
        onClose()
        if ('id' in pick) onAdd(pick.id)
        else void createFieldProperty(pick.make).then(onAdd)
      }}
      onClose={onClose}
    />
  )
}
