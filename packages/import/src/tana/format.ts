// Tana Intermediate Format 2.1 as an import reads it (Tana's reference and
// types: github.com/tanainc/tana-import-tools, docs/tif2.md and
// src/types/types.ts, read 2026-12-31). The published types say what a writer
// may write; these say what a reader may ask, so every member is optional and
// one shape serves every kind of node.

export const TIF_VERSION = 'TanaIntermediateFile V2.1'

export type TifFormat = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'highlight' | 'code'

export interface TifNamePart {
  type?: string
  text?: string
  formats?: TifFormat[]
  nodeId?: string
  date?: string
  user?: string
  url?: string
}

/** A reference by an id alone, or an object that names one with `id` or `uid`, with or without what it points at written out. */
export type TifReference = string | TifNode

export type TifValue = TifNode | string | number | boolean

interface TifTranscript {
  title?: string
  lines?: Array<{ text?: string; speaker?: string }>
}

export interface TifNode {
  type?: string
  id?: string
  uid?: string
  isRef?: boolean
  name?: string
  nameParts?: TifNamePart[]
  description?: string
  alias?: string
  tags?: TifReference[]
  children?: TifNode[]
  inlineNodes?: Record<string, TifNode>
  isSection?: boolean
  isDone?: boolean
  transcripts?: TifTranscript[]
  childrenOmitted?: number
  /** A supertag's. */
  extends?: TifReference[]
  baseTypes?: string[]
  color?: string
  avatar?: { type?: string; string?: string }
  /** A field definition's. */
  dataType?: string
  fixedOptionIds?: TifReference[]
  /** A field's, on a node. */
  field?: TifReference
  values?: TifValue[]
  /** A code block's source, or a chat's messages. */
  content?: string | TifNode[]
  language?: string
  plainText?: boolean
  truncated?: boolean
  /** A URL's or a media node's. */
  url?: string
  visualType?: string
  /** A journal part's. */
  date?: string
  granularity?: string
  replies?: TifNode[]
  author?: { name?: string }
  /** A computed value's text, or a checkbox value's state. */
  value?: string
  checked?: boolean
}

export interface TifContents {
  workspace?: TifNode
  inbox?: TifNode
  library?: TifNode
  schema?: TifNode
  additionalRoots?: TifNode[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** What an export holds, or an error that says in plain words why it can't be read. */
export function readTif(name: string, text: string): TifContents {
  let json: unknown
  try {
    json = JSON.parse(text.replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error(`${name} isn't a JSON file. Export the workspace from Tana as JSON, and pick Tana Intermediate Format 2.1.`)
  }
  if (isObject(json) && Array.isArray(json['docs'])) {
    throw new Error(
      `${name} is Tana's own full JSON. Export the workspace again and pick Tana Intermediate Format 2.1; this file can come beside it, for the dates.`,
    )
  }
  if (!isObject(json) || json['version'] !== TIF_VERSION) {
    const version = isObject(json) && typeof json['version'] === 'string' ? ` It says “${json['version']}”.` : ''
    throw new Error(`${name} isn't in Tana Intermediate Format 2.1.${version}`)
  }
  const contents = json['contents']
  if (!isObject(contents)) throw new Error(`${name} has no contents.`)
  return contents
}

/** When each node was made, by Tana's id, from its full JSON export: the one thing about a node the 2.1 format leaves out. */
export function readTanaDates(name: string, text: string): Map<string, number> {
  let json: unknown
  try {
    json = JSON.parse(text.replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error(`${name} isn't a JSON file.`)
  }
  if (!isObject(json) || !Array.isArray(json['docs'])) throw new Error(`${name} isn't Tana's full JSON export (Tana JSON).`)
  const made = new Map<string, number>()
  for (const doc of json['docs'] as unknown[]) {
    if (!isObject(doc) || typeof doc['id'] !== 'string' || !isObject(doc['props'])) continue
    const at = doc['props']['created']
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) made.set(doc['id'], at)
  }
  return made
}

/** A field value that is a text and no node: null for a node. */
export function literalOf(value: TifValue): string | null {
  if (typeof value !== 'object') return String(value)
  if (value.type === 'computedValue') return value.value ?? ''
  return value.type === 'checkbox' ? String(value.checked === true) : null
}

/** Whether a node only names another. */
export const isReference = (node: TifNode): boolean => node.isRef === true || node.type === 'external'
