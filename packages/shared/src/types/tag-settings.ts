// What a tag's page reads and sets of the tag itself: the fields it inherits
// and the tags it extends (T7), and what builds the text of the rows it tags
// (backlog #31). The tag's task setting and the receipts of its writes stay
// in `block.ts` beside the task changes they hold.

/**
 * A field a tag has through a tag it extends (T7,
 * docs/plans/t7-tag-inheritance.md). A tag's inherited fields come in the
 * order its page shows them: the farthest ancestor's first, each tag's in its
 * `Fields` order. A field the tag binds itself is never inherited.
 */
export interface InheritedTagField {
  propertyId: string
  /** The nearest tag up the lineage whose `Fields` binds it. */
  fromTag: string
  /** Its Required flag, from that nearest binding. */
  required: boolean
}

/** A tag's links (T7): the tags it extends, and the tags below it. */
export interface TagExtends {
  /** The names of the tags it extends, in its order. */
  parents: string[]
  /**
   * Every tag that extends it, directly or further down, by name. None of
   * them can become its parent: that would close a cycle.
   */
  below: string[]
}

/**
 * What builds the text of the rows a tag tags (backlog #31,
 * docs/plans/built-text.md D1): the text you type, or the tag's formula,
 * `:TEXT_BY: formula` in its drawer.
 */
export type TagTextBy = 'typed' | 'formula'
