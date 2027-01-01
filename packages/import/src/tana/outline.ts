// Tana's nodes as rows: their text, note, box, tags, fields and what stands
// under them. A node is written once, where it first stands, and every other
// place of it is a place of the same node.

import { formatOrgDate, formatOrgLink, present, type ImportedPlace, type ImportedRow, type ImportedValues, type SearchQuery } from '@aleph/shared'
import type { ImportNotes } from '../notes.js'
import type { CalendarRows } from './calendar.js'
import { readJournalDate, readTanaDate, type TanaDate } from './dates.js'
import { isReference, literalOf, type TifNode, type TifReference, type TifValue } from './format.js'
import type { Declared, TanaGraph } from './graph.js'
import { holdsInnerGroup } from './flat-query.js'
import type { TanaFull } from './full.js'
import type { Labels } from './labels.js'
import { decodeEntities, namePieces, oneLine, orgText, webPiece, writeWeb, type NameLinks } from './names.js'
import { readQuery, type Named } from './queries.js'
import { fieldsOf, hasContent, type FieldPlan, type Schema } from './schema.js'

type Child = ImportedRow | ImportedPlace

/** An export read, before any of it is a row. */
export interface TanaReading {
  graph: TanaGraph
  schema: Schema
  labels: Labels
  notes: ImportNotes
}

export interface OutlineOptions {
  zone: string
  /** What Tana's full export says beside this one. */
  full: TanaFull
  /** The Aleph id of a workspace that is the whole import, which a search limited to it isn't limited by. */
  whole: string | null
  /** Where a file of Tana's was saved in the workspace, by its address. */
  media: ReadonlyMap<string, string>
  /** The words for a container of the export that is no node here, by its Aleph id. */
  containers: ReadonlyMap<string, string>
}

const blankRow = (id: string, text: string): ImportedRow => ({
  id,
  text,
  created: null,
  note: '',
  task: null,
  code: null,
  query: null,
  tags: [],
  fields: [],
  children: [],
  template: null,
  declined: [],
})

/** What a reference leads to. */
type Target = { kind: 'node'; id: string; label: string } | { kind: 'link'; id: string; label: string } | { kind: 'text'; label: string }

export class Outline {
  /** Aleph's ids of the nodes written so far. */
  readonly homed = new Set<string>()
  /** Every place so far: a node's id to its parents'. */
  private readonly parents = new Map<string, Set<string>>()

  private readonly graph: TanaGraph
  private readonly schema: Schema
  private readonly labels: Labels
  private readonly notes: ImportNotes

  constructor(
    read: TanaReading,
    private readonly calendar: CalendarRows,
    private readonly options: OutlineOptions,
  ) {
    this.graph = read.graph
    this.schema = read.schema
    this.labels = read.labels
    this.notes = read.notes
  }

  // --- a row ----------------------------------------------------------------------

  row(d: Declared, parentId: string): ImportedRow {
    const { node, file } = d
    const id = d.blockId
    this.homed.add(id)
    this.place(id, parentId)
    const search = node.type === 'search' ? this.search(d) : null
    const made: ImportedRow = {
      ...blankRow(id, this.text(d)),
      created: node.id === undefined ? null : (this.options.full.dates.get(node.id) ?? null),
      note: [node.description === undefined ? '' : decodeEntities(node.description), search?.note ?? ''].filter((t) => t !== '').join('\n'),
      task: node.isDone === undefined ? null : node.isDone ? 'done' : 'todo',
      tags: this.schema.tagNames(node, file),
      fields: this.fields(node, file, id),
    }
    if (search !== null) made.query = search.query
    if (node.type === 'codeBlock') made.code = this.code(node, file)
    made.children = [...this.children(node, file, id), ...this.transcripts(d)]
    this.noteLosses(node, file)
    return made
  }

  /** What stands under a node, its fields aside. */
  children(node: TifNode, file: number, parentId: string): Child[] {
    const content = Array.isArray(node.content) ? node.content : []
    // A node both under a row and named there again stands there once.
    const own = new Set((node.children ?? []).flatMap((c) => this.graph.of(c)?.blockId ?? []))
    return [...content, ...(node.children ?? []), ...(node.replies ?? [])].flatMap((child): Child[] => {
      if (child.type === 'field') return []
      const d = this.graph.of(child)
      if (d !== null) return this.declared(d, parentId, own)
      // A search's rows are what it found: they stand where they are.
      if (node.type === 'search') return []
      return this.reference(child, file, parentId, own, child.alias)
    })
  }

  private declared(d: Declared, parentId: string, own: ReadonlySet<string>): Child[] {
    if (d.node.type === 'supertag' || d.node.type === 'fieldDefinition') {
      return this.reference(d.node, d.file, parentId, new Set())
    }
    if (d.node.type === 'journalPart' && this.calendar.take(d, this)) return []
    if (d.node.type === 'chat') return this.chat(d, parentId)
    if (!this.graph.named.has(d.blockId)) {
      const instead = this.withoutRow(d, parentId, own)
      if (instead !== null) {
        this.homed.add(d.blockId)
        return instead
      }
    }
    return [this.row(d, parentId)]
  }

  /** What stands for a node nothing names that needs no row of its own, or null for one that does. */
  private withoutRow(d: Declared, parentId: string, own: ReadonlySet<string>): Child[] | null {
    const { node, file } = d
    // A row over the journal's days alone, which go to the Calendar.
    const children = node.children ?? []
    if (children.length > 0 && !hasContent({ ...node, children: [] }) && children.every((c) => c.type === 'journalPart' && this.graph.of(c) !== null)) {
      return this.children(node, file, parentId)
    }
    if (hasContent(node)) return null
    if (this.labels.of(node, file) === '') return []
    // A row that says only a node's name is a place of that node.
    const pieces = namePieces(node)
    const [only] = pieces
    return pieces.length === 1 && only?.kind === 'node' ? this.reference(only.ref, file, parentId, own, only.alias ?? '') : null
  }

  /** A conversation reads down: a reply is the next row, and only two replies to one message stand under it. */
  private chat(d: Declared, parentId: string): Child[] {
    const out: ImportedRow[] = []
    let message: Declared | null = d
    while (message !== null) {
      const replies: TifNode[] = message.node.replies ?? []
      const next: Declared | null = replies.length === 1 && replies[0] !== undefined ? this.graph.of(replies[0]) : null
      out.push(this.row(next === null ? message : { ...message, node: { ...message.node, replies: [] } }, parentId))
      message = next
    }
    this.notes.add('chat', this.labels.of(d.node, d.file))
    return out
  }

  private transcripts(d: Declared): ImportedRow[] {
    return (d.node.transcripts ?? []).map((t, i) => {
      const key = `${d.key}/transcript/${String(i)}`
      const made = blankRow(this.graph.idOf(key), this.plain(t.title === undefined || t.title === '' ? 'Transcript' : t.title))
      made.children = (t.lines ?? []).map((line, n) => {
        const speaker = line.speaker === undefined || line.speaker === '' ? '' : `${line.speaker}: `
        return blankRow(this.graph.idOf(`${key}/${String(n)}`), this.plain(`${speaker}${line.text ?? ''}`))
      })
      return made
    })
  }

  /** A row of plain words, with an id made from `key`. */
  wordsRow(key: string, words: string): ImportedRow {
    return blankRow(this.graph.idOf(key), this.plain(decodeEntities(words)))
  }

  // --- its text ---------------------------------------------------------------------

  private links(file: number): NameLinks {
    return {
      zone: this.options.zone,
      mention: (ref) => {
        const target = this.resolve(ref, file)
        if (target.kind === 'text') this.noteOutside(ref, file, target.label)
        return target
      },
      linkDay: (iso) => {
        this.calendar.day(iso)
      },
    }
  }

  private plain(text: string): string {
    return orgText([{ kind: 'text', text, em: [] }], this.links(0))
  }

  private text(d: Declared): string {
    const { node, file } = d
    if (node.type === 'codeBlock') return ''
    if (node.url !== undefined) return this.address(node, file)
    if (node.type === 'chat') {
      const words = [node.author?.name ?? '', this.labels.of(node, file)].filter((w) => w !== '')
      return this.plain(words.length === 0 ? 'Chat' : words.join(': '))
    }
    const pieces = namePieces(node)
    return pieces.length === 0 ? this.plain(this.labels.of(node, file)) : orgText(pieces, this.links(file))
  }

  /** A page's row, or a picture's or a film's: the link, or the file where it was saved. */
  private address(node: TifNode, file: number): string {
    const url = node.url ?? ''
    const named = this.labels.of(node, file)
    const saved = this.options.media.get(url)
    if (saved !== undefined) return writeWeb(`file:${saved}`, named === url ? '' : named)
    if (node.type === 'visual') this.notes.add('media-linked', named)
    const kind = node.visualType === 'video' ? 'Video' : 'Image'
    const label = node.type === 'visual' && named === url ? kind : named
    return orgText([webPiece(url, label === url ? '' : label, [])], this.links(file))
  }

  /** What a search looks for, and what its note says: the conditions it came without, or, with none of them, that it was a search. */
  private search({ node, file }: Declared): { query: SearchQuery | null; note: string } {
    const label = this.labels.of(node, file)
    const conditions = this.options.full.searches.get(node.id ?? '') ?? []
    const { filter, missing } = readQuery(conditions, {
      zone: this.options.zone,
      named: (id) => this.named(id, file),
      day: (iso) => this.calendar.link(iso).id,
    })
    const words = missing.join('; ')
    if (filter === null) {
      this.notes.add('search', label)
      const found = (node.children ?? []).filter((c) => this.graph.of(c) === null).length
      const listed = found === 0 ? '' : ` It listed ${String(found)} ${found === 1 ? 'node' : 'nodes'}.`
      return { query: null, note: `A search in Tana.${listed}${words === '' ? '' : ` It looked for: ${words}.`}` }
    }
    if (holdsInnerGroup(filter)) this.notes.add('search-group', label)
    if (words === '') return { query: { filter }, note: '' }
    this.notes.add('search-part', `${label} (${words})`)
    return { query: { filter }, note: `In Tana this search also asked for: ${words}.` }
  }

  /** What a search's condition names, or null for what this export has no node for. */
  private named(id: string, file: number): Named | null {
    const tag = this.schema.tag(id, file)
    if (tag !== null) return { kind: 'tag', tag: tag.name }
    const field = this.schema.field(id, file)
    if (field !== null) return { kind: 'field', field }
    const target = this.graph.target(id, file)
    if (target === null) return null
    if (target.blockId === this.options.whole) return { kind: 'everything' }
    const resolved = this.resolve(id, file)
    return resolved.kind === 'text' ? null : { kind: 'node', id: resolved.id, label: resolved.label, date: target.node.date ?? null }
  }

  private code(node: TifNode, file: number): ImportedRow['code'] {
    const content = typeof node.content === 'string' ? node.content : ''
    if (node.truncated === true) this.notes.add('code-cut', this.labels.of(node, file))
    const source = node.plainText === true ? content : decodeEntities(content)
    return { source: source.replace(/\r\n?/gu, '\n'), language: node.language === undefined || node.language === '' ? null : node.language }
  }

  private noteLosses(node: TifNode, file: number): void {
    const label = this.labels.of(node, file)
    if (node.isSection === true) this.notes.add('section', label)
    if ((node.childrenOmitted ?? 0) > 0) this.notes.add('left-out', label, node.childrenOmitted)
  }

  // --- references -------------------------------------------------------------------

  private resolve(ref: TifReference, file: number): Target {
    const target = this.graph.target(ref, file)
    if (target === null) {
      const known = this.schema.tag(ref, file) ?? this.schema.field(ref, file)
      const label = this.labels.ofReference(ref, file)
      if (known !== null) return { kind: 'node', id: known.id, label: known.name }
      return { kind: 'text', label: label === '' ? 'A node in another Tana workspace' : label }
    }
    const label = this.labels.of(target.node, target.file)
    const container = this.options.containers.get(target.blockId)
    if (container !== undefined) return { kind: 'text', label: container }
    const day = this.calendar.dayOf(target)
    if (day !== null) return { kind: 'link', id: day.id, label: day.label }
    if (target.node.type === 'field') return { kind: 'text', label }
    return { kind: 'node', id: this.schema.idOf(target), label }
  }

  /** A link that is words here, because the export doesn't hold what it names. */
  private noteOutside(ref: TifReference, file: number, label: string): void {
    if (this.graph.target(ref, file) === null) this.notes.add('outside-link', label)
  }

  /** A reference among a node's rows: a place of the node, or a row that links it where a place can't stand. */
  private reference(ref: TifReference, file: number, parentId: string, own: ReadonlySet<string>, words = ''): Child[] {
    const target = this.resolve(ref, file)
    if (target.kind === 'node' && own.has(target.id)) return []
    const linkId = this.graph.idOf(`link:${parentId}/${this.graph.blockIdOf(ref, file)}`)
    if (target.kind === 'text') {
      this.noteOutside(ref, file, target.label)
      return this.linkRow(linkId, parentId, this.plain(target.label))
    }
    if (target.kind === 'link' || this.isAbove(target.id, parentId)) return this.linkRow(linkId, parentId, formatOrgLink(target.id, target.label))
    // A node has one name in Aleph, wherever it stands.
    const alias = decodeEntities(words)
    if (alias !== '' && alias !== target.label) this.notes.add('alias', `${alias} → ${target.label}`)
    if (this.parents.get(target.id)?.has(parentId) === true) return []
    this.place(target.id, parentId)
    return [{ place: target.id, label: target.label }]
  }

  /** A row for a reference that can't be a place, once under a parent. */
  private linkRow(id: string, parentId: string, text: string): ImportedRow[] {
    if (this.parents.get(id)?.has(parentId) === true) return []
    this.place(id, parentId)
    return [blankRow(id, text)]
  }

  private place(id: string, parentId: string): void {
    const parents = this.parents.get(id)
    if (parents === undefined) this.parents.set(id, new Set([parentId]))
    else parents.add(parentId)
  }

  /** Whether `id` is `from` or stands above it, by any place. */
  private isAbove(id: string, from: string): boolean {
    const seen = new Set([from])
    for (const at of seen) {
      if (at === id) return true
      for (const parent of this.parents.get(at) ?? []) seen.add(parent)
    }
    return false
  }

  // --- fields -----------------------------------------------------------------------

  fields(node: TifNode, file: number, holderId: string): ImportedValues[] {
    const out = new Map<string, ImportedValues>()
    for (const entry of fieldsOf(node)) {
      const field = this.schema.field(entry.field ?? '', file)
      if (field === null) {
        this.notes.add('outside-link', this.labels.of(node, file))
        continue
      }
      const held = out.get(field.id) ?? { fieldId: field.id, values: [] }
      const seen = new Set(held.values.map(valueKey))
      for (const value of entry.values ?? []) {
        const made = this.value(field, value, file, holderId)
        if (made === null || seen.has(valueKey(made))) continue
        seen.add(valueKey(made))
        held.values.push(made)
      }
      if (held.values.length > 0) out.set(field.id, held)
    }
    return [...out.values()]
  }

  private value(field: FieldPlan, value: TifValue, file: number, holderId: string): Child | string | null {
    const literal = literalOf(value)
    if (literal !== null || typeof value !== 'object') {
      if (typeof value === 'object' && value.type === 'computedValue') this.notes.add('computed', field.name)
      return this.literal(field, literal ?? '')
    }
    if (isReference(value) || this.graph.of(value) === null) return this.namedValue(field, value, file)
    return this.ownValue(field, present(this.graph.of(value)), holderId)
  }

  private literal(field: FieldPlan, text: string): ImportedPlace | string | null {
    const words = oneLine(text).trim()
    if (words === '') return null
    const option = field.mode === 'fixed' ? field.optionIds.get(words) : undefined
    return option === undefined ? (this.typed(field, words) ?? (this.plain(words) || null)) : { place: option, label: words }
  }

  private namedValue(field: FieldPlan, ref: TifReference, file: number): ImportedPlace | string | null {
    const target = this.resolve(ref, file)
    const node = this.graph.target(ref, file)
    const date =
      node?.node.type === 'journalPart' && node.node.date !== undefined ? readJournalDate(node.node.date, node.node.granularity, this.options.zone) : null
    if (field.type === 'date' && date !== null) return dateText(date)
    if (target.kind === 'text') return target.label === '' ? null : this.literal(field, target.label)
    if (field.type === 'boolean') return this.literal(field, target.label)
    return { place: target.id, label: target.label }
  }

  private ownValue(field: FieldPlan, d: Declared, holderId: string): Child | string | null {
    const label = this.labels.of(d.node, d.file)
    if (this.schema.isOption(d)) return { place: this.schema.idOf(d), label }
    const plain = !hasContent(d.node) && !this.graph.named.has(d.blockId)
    if (plain && label === '') {
      this.homed.add(d.blockId)
      return null
    }
    const pieces = namePieces(d.node)
    const [only] = pieces
    if (plain && pieces.length === 1 && only?.kind === 'node') {
      this.homed.add(d.blockId)
      return this.namedValue(field, only.ref, d.file)
    }
    const typed = this.typed(field, only?.kind === 'date' && pieces.length === 1 ? only.text : label)
    // A text that starts with a link would read as the node it links: it stays a node of its own.
    if (plain && field.mode !== 'nodes' && (typed !== null || only?.kind === 'text')) {
      this.homed.add(d.blockId)
      const text = typed ?? this.text(d)
      return text === '' ? null : text
    }
    const row = this.row(d, holderId)
    return typed === null ? row : { ...row, text: typed }
  }

  /** The text in the form the file holds for the property's type, or null when it isn't one of that type. */
  private typed(field: FieldPlan, text: string): string | null {
    if (field.type === 'number') return Number.isFinite(Number(text)) ? String(Number(text)) : null
    if (field.type === 'boolean') return /^(?:yes|true)$/iu.test(text) ? 'true' : /^(?:no|false)$/iu.test(text) ? 'false' : null
    if (field.type !== 'date') return null
    const date = readTanaDate(text, this.options.zone)
    return date === null ? null : dateText(date)
  }

  /** A tag's value for a field, as the property's default holds it: only a plain text can be one. */
  defaultValue(field: FieldPlan, entry: TifNode): string | null {
    const [value, ...more] = entry.values ?? []
    if (value === undefined || more.length > 0 || field.mode !== 'freeform' || field.type === 'date') return null
    const d = typeof value === 'object' ? this.graph.of(value) : null
    const text =
      literalOf(value) ?? (d === null || hasContent(d.node) || namePieces(d.node).some((p) => p.kind !== 'text') ? '' : this.labels.of(d.node, d.file))
    if (text === '') return null
    if (d !== null) this.homed.add(d.blockId)
    return this.typed(field, text) ?? (field.type === 'free' ? text : null)
  }
}

const valueKey = (value: Child | string): string => (typeof value === 'string' ? `text:${value}` : 'place' in value ? value.place : value.id)

const dateText = (date: TanaDate): string => formatOrgDate(date.value)
