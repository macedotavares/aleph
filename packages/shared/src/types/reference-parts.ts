// What a row's reference count is made of (`services/complete-rows.ts`,
// `referenceParts`): the badge's tooltip names each part, so a person can
// tell where the number comes from. The parts add up to the row's
// `referenceCount`.

export interface ReferenceParts {
  /** Places the node stands in, not counting its Library entry or its pin. */
  places: number
  /** Rows whose text links the node, one for each place they stand in. */
  links: number
  /** Fields holding the node as a value, one for each value. */
  fields: number
  /** On a tag: the rows carrying it, or a tag that extends it. */
  tagged: number
}
