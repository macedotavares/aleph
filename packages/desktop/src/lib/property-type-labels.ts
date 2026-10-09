import type { PrimitiveType } from '@aleph/shared'

/**
 * How a property type is named to the user. One table: the settings rows
 * and the Fields picker say the same word for the same type.
 */
export const PROPERTY_TYPE_LABELS: Record<PrimitiveType, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  boolean: 'Boolean',
  'search-result': 'Search result',
  // System fields (FD4): the block's own times.
  created: 'Created',
  edited: 'Last edited',
}
