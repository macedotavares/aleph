// A Tana workspace, from its export in Tana Intermediate Format 2.1, as what
// Aleph writes (docs/plans/tana-import.md).

import {
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  type ImportedField,
  type ImportedPlace,
  type ImportedRow,
  type ImportedTag,
  type ImportedWorkspace,
  type ImportTarget,
} from '@aleph/shared'
import { ImportNotes } from '../notes.js'
import { settleTemplates } from '../templates.js'
import { CalendarRows } from './calendar.js'
import type { TifNode } from './format.js'
import type { TanaCondition, TanaFull } from './full.js'
import { decodeEntities } from './names.js'
import { TanaGraph, type Declared, type TanaSource } from './graph.js'
import { Labels } from './labels.js'
import { Outline, type TanaReading } from './outline.js'
import { fieldsOf, Schema, tagColor, tagIcon, type FieldPlan, type TagPlan } from './schema.js'

export interface TanaImportOptions {
  /** An id for a name: the same for the same name, always. */
  idOf: (key: string) => string
  /** The workspace's home zone, which a time that names another is told in. */
  zone: string
  /** The tags and properties of the workspace it joins. */
  target: ImportTarget
  /** Whether Tana's home becomes the Notebook, as in a new workspace; otherwise one row of the Notebook holds the import. */
  asHome: boolean
  /** What Tana's full export says beside this one (`readTanaFull`). */
  full?: TanaFull
  /** Where each of Tana's files was saved, by its address (`mediaAddresses`). */
  media?: ReadonlyMap<string, string>
}

type Child = ImportedRow | ImportedPlace

const HOLDER_NAME = 'Tana'
const NOTHING_MORE: TanaFull = { dates: new Map(), searches: new Map() }

class TanaImport implements TanaReading {
  readonly graph: TanaGraph
  readonly labels: Labels
  readonly schema: Schema
  private readonly calendar: CalendarRows
  private readonly outline: Outline
  readonly notes = new ImportNotes()

  constructor(
    sources: readonly TanaSource[],
    private readonly options: TanaImportOptions,
  ) {
    const { zone, target, full = NOTHING_MORE, media = new Map<string, string>() } = options
    this.graph = new TanaGraph(sources, options.idOf)
    this.labels = new Labels(this.graph, zone)
    this.schema = new Schema(this.graph, this.labels, this.notes, target)
    this.calendar = new CalendarRows(this.schema, this.labels, this.notes, zone)
    this.outline = new Outline(this, this.calendar, { zone, full, media, containers: this.containers(), whole: this.whole() })
    for (const conditions of full.searches.values()) this.nameConditions(conditions)
  }

  run(): ImportedWorkspace {
    const tags = this.schema.tags.map((t) => this.tag(t))
    const fields = this.schema.fields.map((f) => this.field(f))
    const rows = this.graph.contents.flatMap((_, file) => this.notebook(file))
    const library = this.library()
    const ws: ImportedWorkspace = {
      rows,
      library,
      days: this.calendar.days,
      tags: tags.filter((_, i) => this.schema.tags[i]?.existing === false),
      fields: fields.filter((_, i) => this.schema.fields[i]?.existing === false),
      bindings: this.schema.tags.flatMap((plan, i) => {
        const has = this.options.target.tags.get(plan.name)?.fieldIds ?? []
        return plan.existing ? (tags[i]?.fieldIds ?? []).filter((id) => !has.includes(id)).map((fieldId) => ({ tagId: plan.id, fieldId })) : []
      }),
      options: fields.flatMap((field, i) => (this.schema.fields[i]?.existing === true ? field.options.map((option) => ({ fieldId: field.id, option })) : [])),
      notes: this.notes.list(),
    }
    settleTemplates(ws, this.options.target)
    return ws
  }

  // --- where the export's containers go ------------------------------------------------

  /** The containers that become no node here, by what Tana calls them: a link to one is its name in words. */
  private containers(): Map<string, string> {
    const out = new Map<string, string>()
    for (const { workspace, inbox, library, schema } of this.graph.contents) {
      const words: Array<[TifNode | undefined, string, boolean]> = [
        [workspace, 'Home', this.options.asHome],
        [inbox, 'Inbox', (inbox?.children ?? []).length === 0],
        [library, 'Library', true],
        [schema, 'Schema', true],
      ]
      for (const [node, name, gone] of words) {
        const d = node === undefined ? null : this.graph.of(node)
        if (d !== null && gone) out.set(d.blockId, this.labels.of(d.node, d.file) || name)
      }
    }
    return out
  }

  /** The workspace's id, when everything imported is in it. */
  private whole(): string | null {
    const [only, ...more] = this.graph.contents
    return this.options.asHome && more.length === 0 ? this.idOf(only?.workspace) : null
  }

  /** A node a search names keeps a row of its own, as one a text names does. */
  private nameConditions(conditions: readonly TanaCondition[]): void {
    for (const { id, values } of conditions) {
      for (const file of this.graph.contents.keys()) {
        const target = this.graph.target(id, file)
        if (target !== null) this.graph.named.add(target.blockId)
      }
      this.nameConditions(values ?? [])
    }
  }

  private idOf(node: TifNode | undefined): string | null {
    return node === undefined ? null : (this.graph.of(node)?.blockId ?? null)
  }

  /** A file's rows for the Notebook: its home's, its inbox's and its other roots'. */
  private notebook(file: number): Child[] {
    const { workspace, inbox, additionalRoots } = this.graph.contents[file] ?? {}
    const holderId = this.options.asHome ? HOME_BLOCK_ID : (this.idOf(workspace) ?? this.options.idOf(`holder:${String(file)}`))
    const rows: Child[] = []
    if (workspace !== undefined) rows.push(...this.outline.children(workspace, file, holderId))
    const inboxed = inbox === undefined ? null : this.graph.of(inbox)
    if (inboxed !== null && (inboxed.node.children ?? []).length > 0) rows.push({ ...this.outline.row(inboxed, holderId), text: 'Inbox' })
    if (additionalRoots !== undefined) rows.push(...this.outline.children({ children: additionalRoots }, file, holderId))
    if (this.options.asHome || rows.length === 0) return rows
    const named = workspace === undefined ? '' : this.labels.of(workspace, file)
    return [{ ...this.outline.wordsRow('holder', named === '' ? HOLDER_NAME : named), id: holderId, children: rows }]
  }

  /** What stands in no outline: Tana's Library, and every node nothing else wrote. */
  private library(): ImportedRow[] {
    const roots = new Set(this.graph.contents.flatMap((c) => [c.workspace, c.inbox, c.library, c.schema]))
    return this.graph.all.flatMap((d): ImportedRow[] => {
      if (roots.has(d.node) || this.outline.homed.has(d.blockId) || this.isStructure(d)) return []
      return this.outline.children({ children: [d.node] }, d.file, LIBRARY_BLOCK_ID).filter((c): c is ImportedRow => !('place' in c))
    })
  }

  /** What the tags and properties already hold: a definition, a field entry, an option that became another, a heading over definitions. */
  private isStructure(d: Declared): boolean {
    const { type, children = [] } = d.node
    if (type === 'field' || type === 'supertag' || type === 'fieldDefinition' || (d.position !== 'child' && this.schema.isOption(d))) return true
    const only = (nodes: typeof children): boolean =>
      nodes.length > 0 && nodes.every((n) => n.type === 'supertag' || n.type === 'fieldDefinition' || ((n.type ?? 'node') === 'node' && only(n.children ?? [])))
    return only(children) && !this.graph.named.has(d.blockId)
  }

  // --- tags and properties --------------------------------------------------------------

  private tag(plan: TagPlan): ImportedTag {
    const parents = plan.definitions.flatMap((d) => (d.node.extends ?? []).flatMap((ref) => this.schema.tag(ref, d.file)?.name ?? []))
    const fieldIds = plan.definitions.flatMap((d) => fieldsOf(d.node).flatMap((f) => this.schema.field(f.field ?? '', d.file)?.id ?? []))
    // An existing tag keeps its own Template: the import's rows go to the Library with what else has no place.
    const template = plan.existing ? [] : plan.definitions.flatMap((d) => this.outline.children(d.node, d.file, plan.id))
    return {
      id: plan.id,
      name: plan.name,
      extends: [...new Set(parents)].filter((name) => name !== plan.name),
      fieldIds: [...new Set(fieldIds)],
      template,
      note: this.descriptions(plan),
      color: tagColor(plan),
      icon: tagIcon(plan),
    }
  }

  private field(plan: FieldPlan): ImportedField {
    const options = [...plan.options.values()].map((o): Child => {
      if (o.declared === null) return this.outline.wordsRow(`option:${plan.id}/${o.text}`, o.text)
      if (o.declared.position === 'child') return { place: o.id, label: o.text }
      return this.outline.row(o.declared, plan.id)
    })
    const { id, name, type, mode, multi, pickTag } = plan
    return { id, name, type, mode, multi, options, pickTag, defaultValue: this.defaultOf(plan), note: this.descriptions(plan) }
  }

  /** The value every tag that gives one gives. */
  private defaultOf(plan: FieldPlan): string | null {
    const found = new Set<string | null>()
    for (const tag of this.schema.tags) {
      for (const d of tag.definitions) {
        const entries = fieldsOf(d.node).filter((f) => (f.values ?? []).length > 0 && this.schema.field(f.field ?? '', d.file) === plan)
        for (const entry of entries) found.add(this.outline.defaultValue(plan, entry))
      }
    }
    const [only = null] = found
    if (found.size === 1 && only !== null && !plan.existing) return only
    if (found.size > 0) this.notes.add('default-dropped', plan.name)
    return null
  }

  private descriptions(plan: TagPlan | FieldPlan): string {
    return [...new Set(plan.definitions.map((d) => decodeEntities(d.node.description ?? '')))].filter((t) => t !== '').join('\n')
  }
}

/** What Tana's export holds, in Aleph's terms. Throws, in words for the person, when a file isn't one it reads. */
export function importTana(sources: readonly TanaSource[], options: TanaImportOptions): ImportedWorkspace {
  return new TanaImport(sources, options).run()
}

/** The addresses of the pictures and films an export links, each once. */
export function mediaAddresses(sources: readonly TanaSource[]): string[] {
  const graph = new TanaGraph(sources, (key) => key)
  return [...new Set(graph.all.flatMap(({ node }) => (node.type === 'visual' && node.url !== undefined && /^https?:/iu.test(node.url) ? [node.url] : [])))]
}
