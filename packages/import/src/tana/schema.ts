// Tana's supertags and field definitions as Aleph's tags and properties:
// which name each takes, which of them become one, and which join a tag or
// a property the workspace already has. Aleph holds one tag and one
// property of a name, where Tana holds as many as the person made.

import {
  canonicalTagName,
  displayTagName,
  normalTagColor,
  type ImportedField,
  type ImportTarget,
  type ImportTargetField,
  type PrimitiveType,
  type ValuesMode,
} from '@aleph/shared'
import type { ImportNotes } from '../notes.js'
import { isReference, literalOf, type TifNode, type TifReference, type TifValue } from './format.js'
import type { Declared, TanaGraph } from './graph.js'
import type { Labels } from './labels.js'
import { oneLine } from './names.js'

/** A definition as the export gives it, or all a reference says about one it doesn't hold. */
interface Definition {
  blockId: string
  node: TifNode
  file: number
  declared: Declared | null
}

export interface TagPlan {
  id: string
  name: string
  /** The workspace's own, which gains fields and nothing else. */
  existing: boolean
  definitions: Definition[]
}

/** An option of a property with fixed values: a node, or a value's text that no option has. */
interface OptionPlan {
  id: string
  text: string
  declared: Declared | null
}

export interface FieldPlan {
  id: string
  name: string
  type: PrimitiveType
  mode: ValuesMode
  multi: boolean
  pickTag: string | null
  existing: boolean
  definitions: Definition[]
  /** The options written, by their ids; an existing property adds them to its own. */
  options: Map<string, OptionPlan>
  /** Every option's id by its text, the workspace's own included. */
  optionIds: Map<string, string>
}

const TYPES: Record<string, PrimitiveType> = { number: 'number', integer: 'number', boolean: 'boolean', date: 'date' }

/** The field entries among a node's rows. */
export const fieldsOf = (node: TifNode): TifNode[] => (node.children ?? []).filter((c) => c.type === 'field' && c.field !== undefined)

/** Whether a node holds more than its name. */
export function hasContent(node: TifNode): boolean {
  return (
    (node.children ?? []).length > 0 ||
    (node.tags ?? []).length > 0 ||
    (node.description ?? '') !== '' ||
    node.isDone !== undefined ||
    (node.transcripts ?? []).length > 0 ||
    (node.type !== undefined && node.type !== 'node')
  )
}

export class Schema {
  readonly tags: TagPlan[] = []
  readonly fields: FieldPlan[] = []
  private readonly tagOf = new Map<string, TagPlan>()
  private readonly fieldOf = new Map<string, FieldPlan>()
  /** A node that is an option, to the option it became. */
  private readonly optionOf = new Map<string, string>()
  private readonly uses = new Map<string, { most: number; values: Array<{ value: TifValue; file: number }> }>()
  /** The tag a definition first stands under, which tells two fields of one name apart. */
  private readonly ownerTag = new Map<string, string>()

  constructor(
    private readonly graph: TanaGraph,
    private readonly labels: Labels,
    private readonly notes: ImportNotes,
    private readonly target: ImportTarget,
  ) {
    this.readUses()
    for (const d of this.definitions('supertag', (n) => [...(n.tags ?? []), ...(n.extends ?? [])])) this.planTag(d)
    for (const tag of this.tags) {
      for (const d of tag.definitions) {
        for (const f of fieldsOf(d.node)) {
          const id = graph.blockIdOf(f.field ?? '', d.file)
          if (!this.ownerTag.has(id)) this.ownerTag.set(id, tag.name)
        }
      }
    }
    for (const d of this.definitions('fieldDefinition', (n) => (n.field === undefined ? [] : [n.field]))) this.planField(d)
    for (const field of this.fields) this.planOptions(field)
  }

  tag(ref: TifReference, file: number): TagPlan | null {
    return this.tagOf.get(this.graph.blockIdOf(ref, file)) ?? null
  }

  field(ref: TifReference, file: number): FieldPlan | null {
    return this.fieldOf.get(this.graph.blockIdOf(ref, file)) ?? null
  }

  /** The id a declared node is written under: its own, or that of the tag, property or option it became one with. */
  idOf(node: Declared): string {
    return this.tagOf.get(node.blockId)?.id ?? this.fieldOf.get(node.blockId)?.id ?? this.optionOf.get(node.blockId) ?? node.blockId
  }

  isOption(node: Declared): boolean {
    return this.optionOf.has(node.blockId)
  }

  /** The names of a node's tags, a tag the export says nothing about left out. */
  tagNames(node: TifNode, file: number): string[] {
    const names = (node.tags ?? []).flatMap((ref) => {
      const tag = this.tag(ref, file)
      if (tag === null) this.notes.add('outside-link', this.labels.of(node, file))
      return tag === null ? [] : [tag.name]
    })
    return [...new Set(names)]
  }

  /** The definitions of a kind: those declared, then those only a reference describes. */
  private definitions(type: 'supertag' | 'fieldDefinition', refsOf: (node: TifNode) => TifReference[]): Definition[] {
    const out: Definition[] = this.graph.all.filter((d) => d.node.type === type).map((d) => ({ blockId: d.blockId, node: d.node, file: d.file, declared: d }))
    const seen = new Set(out.map((d) => d.blockId))
    for (const { node, file } of this.graph.all) {
      for (const ref of refsOf(node)) {
        const blockId = this.graph.blockIdOf(ref, file)
        if (seen.has(blockId) || typeof ref === 'string' || this.labels.of(ref, file) === '') continue
        seen.add(blockId)
        out.push({ blockId, node: ref, file, declared: null })
      }
    }
    return out
  }

  private planTag(d: Definition): void {
    const label = this.labels.of(d.node, d.file)
    // The tag an earlier import made from it, whatever it is called by now.
    const again = [...this.target.tags].find(([, t]) => t.id === d.blockId)?.[0]
    const name = again ?? (canonicalTagName(label) || 'tag')
    if (again === undefined && displayTagName(name) !== label.toLowerCase()) this.notes.add('tag-renamed', `${label} → ${displayTagName(name)}`)
    const same = this.tags.find((t) => t.name === name)
    if (same !== undefined) {
      this.notes.add('tag-merged', label)
      same.definitions.push(d)
      this.tagOf.set(d.blockId, same)
      return
    }
    const own = this.target.tags.get(name)
    const plan: TagPlan = { id: own?.id ?? d.blockId, name, existing: own !== undefined, definitions: [d] }
    this.tags.push(plan)
    this.tagOf.set(d.blockId, plan)
  }

  private readUses(): void {
    for (const { node, file } of this.graph.all) {
      const counts = new Map<string, number>()
      for (const field of fieldsOf(node)) {
        const id = this.graph.blockIdOf(field.field ?? '', file)
        const values = field.values ?? []
        const use = this.uses.get(id) ?? { most: 0, values: [] }
        use.values.push(...values.map((value) => ({ value, file })))
        counts.set(id, (counts.get(id) ?? 0) + values.length)
        use.most = Math.max(use.most, counts.get(id) ?? 0)
        this.uses.set(id, use)
      }
    }
  }

  private planField(d: Definition): void {
    const label = this.labels.of(d.node, d.file) || 'Property'
    const kind = d.node.dataType
    const type = TYPES[kind ?? ''] ?? 'free'
    const mode: ValuesMode = kind === 'options' ? 'fixed' : kind === 'instance' ? 'nodes' : 'freeform'
    const plain = type === 'free' && mode !== 'fixed'
    const multi = plain || (this.uses.get(d.blockId)?.most ?? 0) > 1
    const fits = (f: Pick<ImportedField, 'type' | 'mode'>): boolean => f.type === type && f.mode === mode
    const name = this.freeName(label, d, fits, multi)
    const same = this.fields.find((f) => f.name === name)
    if (same !== undefined) {
      this.notes.add('field-merged', label)
      same.definitions.push(d)
      same.multi ||= multi
      this.fieldOf.set(d.blockId, same)
      return
    }
    const own = this.target.fields.find((f) => f.name === name)
    const plan: FieldPlan = {
      id: own?.id ?? (this.earlier(d) === undefined ? d.blockId : this.graph.idOf(`field:${name}/${d.blockId}`)),
      name,
      type,
      mode,
      multi: own?.multi ?? multi,
      pickTag: mode === 'nodes' ? this.commonTag(d.blockId) : null,
      existing: own !== undefined,
      definitions: [d],
      options: new Map(),
      optionIds: new Map((own?.options ?? []).map((o) => [o.text, o.id])),
    }
    this.fields.push(plan)
    this.fieldOf.set(d.blockId, plan)
  }

  /** The property an earlier import made from a definition, whatever it is called by now. */
  private earlier(d: Definition): ImportTargetField | undefined {
    return this.target.fields.find((f) => f.id === d.blockId)
  }

  /** `label`, or, when a property of that name holds another kind of value, a name of its own. */
  private freeName(label: string, d: Definition, fits: (f: Pick<ImportedField, 'type' | 'mode'>) => boolean, multi: boolean): string {
    const taken = (name: string): boolean => {
      const own: ImportTargetField | undefined = this.target.fields.find((f) => f.name === name)
      if (own !== undefined) return !fits(own) || (multi && !own.multi)
      const planned = this.fields.find((f) => f.name === name)
      return planned !== undefined && !fits(planned)
    }
    const again = this.earlier(d)?.name
    if (again !== undefined && !taken(again)) return again
    if (!taken(label)) return label
    const tag = this.ownerTag.get(d.blockId)
    const names = [`${label} (${tag === undefined ? 'Tana' : displayTagName(tag)})`]
    for (let i = 2; names.every(taken); i++) names.push(`${label} (${String(i)})`)
    const name = names.at(-1) ?? label
    this.notes.add('field-renamed', `${label} → ${name}`)
    return name
  }

  /** The one tag every node a field points at has. */
  private commonTag(fieldId: string): string | null {
    let common: string[] | null = null
    for (const { value, file } of this.uses.get(fieldId)?.values ?? []) {
      if (literalOf(value) !== null || typeof value !== 'object') continue
      const target = isReference(value) ? this.graph.target(value, file) : this.graph.of(value)
      if (target === null) continue
      const names = (target.node.tags ?? []).flatMap((ref) => this.tag(ref, target.file)?.name ?? [])
      common = common === null ? names : common.filter((n) => names.includes(n))
    }
    return common?.[0] ?? null
  }

  /** The options a definition lists, then the values nodes have that it doesn't. */
  private planOptions(field: FieldPlan): void {
    if (field.mode !== 'fixed') return
    for (const d of field.definitions) {
      for (const ref of d.node.fixedOptionIds ?? []) this.planOption(field, this.graph.target(ref, d.file), this.labels.ofReference(ref, d.file))
      const inline = Object.values(d.node.inlineNodes ?? {}).filter((n) => n.type === undefined || n.type === 'node')
      for (const n of inline) this.planOption(field, this.graph.of(n), this.labels.of(n, d.file))
      for (const { value, file } of this.uses.get(d.blockId)?.values ?? []) this.planUsedOption(field, value, file)
    }
  }

  private planUsedOption(field: FieldPlan, value: TifValue, file: number): void {
    const literal = literalOf(value)
    if (literal !== null || typeof value !== 'object') this.planOption(field, null, oneLine(literal ?? '').trim())
    else this.planOption(field, isReference(value) ? this.graph.target(value, file) : this.graph.of(value), this.labels.ofReference(value, file))
  }

  private planOption(field: FieldPlan, declared: Declared | null, text: string): void {
    if (declared !== null && (this.optionOf.has(declared.blockId) || this.isDefinition(declared))) return
    if (text === '' && declared === null) return
    const again = declared === null ? undefined : [...field.optionIds.values()].find((id) => id === declared.blockId)
    const known = again ?? field.optionIds.get(text)
    // An option of the same name is the same option, unless this one holds something.
    if (known !== undefined && (declared === null || (declared.position !== 'child' && !hasContent(declared.node)))) {
      if (declared !== null) this.optionOf.set(declared.blockId, known)
      return
    }
    const id = declared?.blockId ?? this.graph.idOf(`option:${field.id}/${text}`)
    field.options.set(id, { id, text, declared })
    if (known === undefined) field.optionIds.set(text, id)
    if (declared !== null) this.optionOf.set(declared.blockId, id)
  }

  private isDefinition(node: Declared): boolean {
    return node.node.type === 'supertag' || node.node.type === 'fieldDefinition' || node.node.type === 'journalPart'
  }
}

/** A tag's colour, from the first of its definitions that has one Aleph can show. */
export function tagColor(plan: TagPlan): string | null {
  for (const { node } of plan.definitions) {
    const color = node.color === undefined ? null : normalTagColor(node.color)
    if (color !== null) return color
  }
  return null
}

/** A tag's icon, where Tana's is an emoji. */
export function tagIcon(plan: TagPlan): string | null {
  for (const { node } of plan.definitions) {
    const text = node.avatar?.string?.trim() ?? ''
    if (/^\p{Extended_Pictographic}/u.test(text) && !/\s/u.test(text)) return text
  }
  return null
}
