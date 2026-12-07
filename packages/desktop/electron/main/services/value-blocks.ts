// A field's value as its editor makes it (`PropertyField`): a block of its
// own holding the text, placed nowhere, which the value names; a Date's
// text written through its writer (`setDatePropertyValue`), as its picker
// writes it. A value with no block of its own (`addPropertyValue` with no
// ref) loads as one from the file, but until then a window showing the
// field draws nothing for it: a write made outside the editor (a kept page,
// the backlog's tool, a connection) goes through here.

import type { PropertyValue } from '@aleph/shared'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { setDatePropertyValue } from './date-values.js'

type FieldAddress = Parameters<typeof addPropertyValue>[1]

/** A text value, or a Date's (`2026-11-17`), added to `field` with its own block. */
export function addValueBlock(ctx: Ctx, field: FieldAddress, text: string, type: string): PropertyValue {
  const date = type === 'date'
  const block = createBlock(ctx, date ? '' : text, null, null, 'a0').block.id
  const value = addPropertyValue(ctx, field, date ? '' : text, block)
  if (date) setDatePropertyValue(ctx, value.id, text)
  return value
}
