import type { PrimitiveType, ValuesMode } from '@aleph/shared'

/**
 * How a property type is named to the user. One table: the settings rows
 * and the Fields picker say the same word for the same type.
 */
export const PROPERTY_TYPE_LABELS: Record<PrimitiveType, string> = {
  free: 'Free',
  number: 'Number',
  date: 'Date',
  boolean: 'Boolean',
}

/** How a Values choice is named to the user. */
export const VALUES_MODE_LABELS: Record<ValuesMode, string> = {
  freeform: 'Freeform',
  fixed: 'Fixed options',
  nodes: 'Nodes',
}
