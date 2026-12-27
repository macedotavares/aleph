// A field a tag's checkbox sets (T9), as a change of the box found it: what the
// undo of a tick, of a tag's task setting and of a connection's tick puts back.

/** One value of the field, and the node it named. */
interface TaskFieldValue {
  value: string
  refBlockId: string | null
  refContent: string | null
  /**
   * When the node was made: one that said only what the box writes goes for
   * good with its value, and the undo makes it again as it was (backlog #1858).
   */
  refCreated?: number
}

/** One field's values, as a change of its box found them. */
export interface TaskFieldSnapshot {
  blockId: string
  /** The field's definition. */
  propertyId: string
  values: TaskFieldValue[]
  /**
   * The nodes a tick sent to the Trash, which its undo takes out of it
   * (backlog #1858). Absent when none went, and in a snapshot recorded before.
   */
  trashed?: string[]
}
