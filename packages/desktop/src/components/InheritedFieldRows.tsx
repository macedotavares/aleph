import { useRowList } from '../contexts/RowsModelContext.js'
import { RANK } from '../lib/visible-rows.js'
import { PROPERTIES_BLOCK_ID, displayTagName, type InheritedTagField } from '@aleph/shared'
import { useChildren, WHOLE_LIST } from '../hooks/useChildren.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { listingRow } from '../lib/decoration.js'
import { ringRowBell } from '../lib/row-bell.js'
import type { RowGestures } from '../lib/row-gestures.js'
import { OutlineItem } from './OutlineItem.js'
import { TagChip } from './TagChip.js'

// The fields a tag has through the tags it extends (T7,
// docs/plans/t7-tag-inheritance.md), at the top of its `Fields`: the
// farthest ancestor's first, as a tagged block seeds them.
//
// Each is the definition's own row, drawn the way a block's properties
// table draws a field's name (rule §10): the row primitive, as a read-only
// pill, with a listing's capabilities. A mark after it says where the field
// comes from, and opens that tag. What the row can't do here it refuses:
// no drag, no indent, no delete, no settings rows. The field is configured
// on the tag that binds it. Binding the same field on this tag moves it into
// this tag's own rows, where its Required flag is this tag's.

/**
 * Every key a tree row would act on, answered with nothing; a move, which
 * the row refuses on purpose, with the bell (every no-op move rings, your
 * third look of 2026-10-09). Tab and Shift+Tab ring from the row itself.
 */
const INERT: RowGestures = {
  onEnter: () => {},
  onEnterEmpty: () => {},
  onShiftEnter: () => {},
  onBackspaceEmpty: () => {},
  onMoveUp: () => { ringRowBell(document.activeElement) },
  onMoveDown: () => { ringRowBell(document.activeElement) },
  onDelete: () => {},
  canDelete: false,
}

/**
 * `fields` comes from the host, `useInheritedTagFields`: the `Fields` row
 * needs it anyway, to know it has something under it.
 */
export function InheritedFieldRows({
  fields,
  ancestorIds,
  onHoist,
}: {
  fields: InheritedTagField[]
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[]) => void
}) {
  // The definitions' own rows under Properties, which the rows render.
  const { items: definitions } = useChildren(PROPERTIES_BLOCK_ID, true, WHOLE_LIST)
  const { navigateToTag } = useNavigationContext()
  // The rows drawn, in order, for the visible-rows model.
  useRowList([RANK.inherited], fields.flatMap((field) => {
    const def = definitions.find(d => d.block.id === field.propertyId)
    return def === undefined ? [] : [def.placement.id]
  }))
  if (fields.length === 0) return null

  return (
    <>
      {fields.map((field) => {
        const def = definitions.find(d => d.block.id === field.propertyId)
        if (def === undefined) return null
        return (
          <div key={`inherited:${field.propertyId}`} className="inherited-field-row">
            <OutlineItem
              item={def}
              parentBlockId={PROPERTIES_BLOCK_ID}
              grandparentBlockId={null}
              siblings={definitions}
              selfIndex={definitions.indexOf(def)}
              ancestorIds={ancestorIds}
              onHoist={onHoist}
              decorationOverrides={{ ...listingRow({ editors: false }), notes: false, referenceCount: false, published: false }}
              asClonePill
              onDetachOverride={() => {}}
              rowGestures={INERT}
              rowExtrasAppend={
                <span className="inherited-field-mark">
                  {field.required && <span className="inherited-field-required">required</span>}
                  <button
                    type="button"
                    className="inherited-field-source"
                    onClick={(e) => { e.stopPropagation(); navigateToTag(field.fromTag) }}
                    onMouseDown={(e) => { e.stopPropagation() }}
                    aria-label={`From #${displayTagName(field.fromTag)}`}
                  >
                    from <TagChip tag={field.fromTag} readOnly />
                  </button>
                </span>
              }
            />
          </div>
        )
      })}
    </>
  )
}
