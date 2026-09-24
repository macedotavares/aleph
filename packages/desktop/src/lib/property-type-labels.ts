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
  url: 'URL',
  image: 'Image',
  file: 'File',
  location: 'Location',
}
