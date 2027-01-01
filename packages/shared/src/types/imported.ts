// What an import brings, whatever app it comes from (docs/plans/tana-import.md):
// rows, days, tags and properties in Aleph's terms, their texts already in
// Org's inline form. A reader for one app's export (`@aleph/import`) builds it,
// and the main process writes it into a workspace's files.

import type { PrimitiveType, TaskState, ValuesMode } from './block.js'
import type { SearchQuery } from './search.js'

/** One more place of a node that stands somewhere else, or a value that names a node. */
export interface ImportedPlace {
  place: string
  label: string
}

/** A property's values on one node, in their order. */
export interface ImportedValues {
  fieldId: string
  /** A node of its own, a node named, or a text in the form the file holds for the property's type. */
  values: Array<ImportedRow | ImportedPlace | string>
}

export interface ImportedRow {
  id: string
  /** The row's text in Org's inline form; empty for code, which `code` holds. */
  text: string
  /** When it was made, in ms, where the export says. */
  created: number | null
  note: string
  task: TaskState | null
  code: { source: string; language: string | null } | null
  /** What a search node looks for; null for any other row. */
  query: SearchQuery | null
  tags: string[]
  fields: ImportedValues[]
  children: Array<ImportedRow | ImportedPlace>
  /** The Template row this one was made from, so that the tag gives the node no second copy. */
  template: { tag: string; source: string } | null
  /** The Template rows of its tags the node doesn't hold, so that the load adds none. */
  declined: ImportedPlace[]
}

/** What a day of the Calendar takes. */
export interface ImportedDay {
  tags: string[]
  fields: ImportedValues[]
  children: Array<ImportedRow | ImportedPlace>
  declined: ImportedPlace[]
}

export interface ImportedField {
  id: string
  name: string
  type: PrimitiveType
  mode: ValuesMode
  multi: boolean
  /** In their order: a node of its own, or one that stands in an outline. */
  options: Array<ImportedRow | ImportedPlace>
  /** The tag whose nodes a field of nodes offers, where its values agree on one. */
  pickTag: string | null
  /** As the definition's drawer holds it. */
  defaultValue: string | null
  note: string
}

export interface ImportedTag {
  id: string
  name: string
  extends: string[]
  fieldIds: string[]
  template: Array<ImportedRow | ImportedPlace>
  note: string
  color: string | null
  icon: string | null
}

/** What came across in another shape, or stayed behind, for the person to read. */
export interface ImportNote {
  kind: ImportNoteKind
  count: number
  /** The first few it is about, by name. */
  examples: string[]
}

export type ImportNoteKind =
  | 'search'
  | 'search-part'
  | 'search-group'
  | 'section'
  | 'chat'
  | 'media-linked'
  | 'outside-link'
  | 'left-out'
  | 'code-cut'
  | 'computed'
  | 'tag-merged'
  | 'tag-renamed'
  | 'field-merged'
  | 'field-renamed'
  | 'period'
  | 'alias'
  | 'default-dropped'

export interface ImportedWorkspace {
  /** Rows for the Notebook. */
  rows: Array<ImportedRow | ImportedPlace>
  /** Nodes that stand in no outline. */
  library: ImportedRow[]
  /** By ISO date: each day that holds something, and each one a text links. */
  days: Map<string, ImportedDay>
  tags: ImportedTag[]
  fields: ImportedField[]
  /** What tags and properties the workspace already has gain. */
  bindings: Array<{ tagId: string; fieldId: string }>
  options: Array<{ fieldId: string; option: ImportedRow | ImportedPlace }>
  notes: ImportNote[]
}

/** A row of a tag's Template, as a tagged node's copies are matched to it. */
export interface ImportTemplateRow {
  id: string
  text: string
  /** What a row of the same text must be to be its copy; code, or a node that stands elsewhere, is only ever declined. */
  copy: 'plain' | 'search' | null
  children: ImportTemplateRow[]
}

/** A tag the workspace holds already. */
export interface ImportTargetTag {
  id: string
  extends: string[]
  /** Its fields, those it takes from the tags it extends included. */
  fieldIds: string[]
  /** Its own Template, without those of the tags it extends. */
  template: ImportTemplateRow[]
}

/** A property the workspace holds already. */
export interface ImportTargetField extends Pick<ImportedField, 'id' | 'name' | 'type' | 'mode' | 'multi'> {
  options: Array<{ id: string; text: string }>
}

/** What a workspace holds already that an import joins by name. */
export interface ImportTarget {
  tags: Map<string, ImportTargetTag>
  fields: ImportTargetField[]
}
