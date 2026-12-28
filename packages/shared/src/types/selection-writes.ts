// What the rows' toolbar reads and writes over a selection (backlog #112,
// docs/plans/rows-toolbar.md, parts 2 and 3): the tags and the fields the
// selected blocks hold, read in one call, and a field set on every one of
// them that can take it, in one call its receipt undoes.

import type { AddedTag, PrimitiveType, ValuesMode } from './block.js'

/** A tag some selected block carries, and the blocks that carry it. */
export interface SelectionTag {
  tag: string
  blockIds: string[]
}

/** What a field holds across the selected blocks that have it. */
export type SelectionFieldValue =
  | { kind: 'empty' }
  | { kind: 'mixed' }
  /** Every block that has the field holds this one value; `refBlockId` is the node it names. */
  | { kind: 'same'; label: string; refBlockId: string | null }

/** A field some selected block has (a value of it, or a tag that gives it), with the blocks that have it. */
export interface SelectionField {
  propertyId: string
  name: string
  type: PrimitiveType
  valuesMode: ValuesMode
  blockIds: string[]
  value: SelectionFieldValue
}

/** The selection's tags and fields, each in the order its first block reads them. */
export interface SelectionFacts {
  tags: SelectionTag[]
  fields: SelectionField[]
  /** The blocks a property can go on, in the order asked: the main process decides (backlog #2143). */
  takers: string[]
}

/**
 * A field set on blocks (`set_field_on_blocks`). `value` is a value's text:
 * a Date's `YYYY-MM-DD` form (its own block holds the Org stamp), a Yes/no
 * field's `true` or `false`. `refBlockId` names the node an option or a
 * node value is.
 */
export interface SetFieldRequest {
  /** Null with `make`: the property is made with the values. */
  propertyId: string | null
  /**
   * A new property's name (backlog #2143): a Text property of several values,
   * made at the first block that takes it, so none is made where no block
   * does. With `propertyId` too, a redo, that property comes back.
   */
  make?: string
  blockIds: string[]
  value: string
  refBlockId: string | null
  /**
   * The blocks were put by hand in this group of a list grouped by the field
   * (backlog #2153): each takes the group's value, whether or not it has the
   * field, and one already in the group keeps its own. The main process reads
   * the value, so `value` and `refBlockId` say nothing. A field a formula or a
   * variable sets is left alone.
   */
  group?: GroupTaken
}

/** A group of a grouped list, by its key, and rows near by to copy its value from where it is no node. */
export interface GroupTaken {
  key: string
  like: string[]
}

/** One block a field was set on: the value it got, and its field's rows as they were. */
export interface SetFieldRow {
  blockId: string
  valueId: string
  /** The block hid the property, which the set shows again: its undo hides it. */
  hidden: boolean
  /** The block's field row, as SQLite held it before; null when the set made it. */
  row: Record<string, unknown> | null
  values: Array<Record<string, unknown>>
  /** The value's own node, made by the set: its undo takes it away. Null for a node picked. */
  made: string | null
  /** The nodes the values it replaced lived in alone, put in the Trash as a removed value's are: its undo brings them back. */
  trashed: string[]
}

/** What `set_field_on_blocks` did, for its undo: the blocks it changed, out of `asked`. */
export interface SetFieldReceipt {
  /** Null when a property was to be made and no block could take it. */
  propertyId: string | null
  asked: number
  rows: SetFieldRow[]
  /** The set made the property, or a redo brought it back: its undo puts it in the Trash. */
  madeProperty: boolean
}

/** A tag put on a block by `add_tag_to_blocks`, with what its undo takes back. */
export interface TaggedBlock {
  blockId: string
  receipt: AddedTag
}
