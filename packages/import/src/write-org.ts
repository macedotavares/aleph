// An import written into a workspace's org text, the one a load reads
// (`joinFolder`): new headings under the anchors, and lines inside the tags
// and properties that gain some. The load is lenient (a day's heading twice
// is one day, a link can come before what it names), and the save after it
// writes every heading as Aleph does, so this writes what a load reads and
// leaves the form to the serializer.

import {
  FIELDS_KIND,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  HOME_BLOCK_ID,
  OPTIONS_KIND,
  PROPERTIES_BLOCK_ID,
  PROPERTIES_KIND,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  formatOrgTimestamp,
  headingLine,
  normalizeNote,
  noteBodyLines,
  srcBlockLines,
} from '@aleph/org'
import {
  CODE_KIND,
  ZWSP,
  dayBlockId,
  dayHeading,
  formatOrgLink,
  monthHeading,
  type ImportedDay,
  type ImportedField,
  type ImportedPlace,
  type ImportedRow,
  type ImportedTag,
  type ImportedValues,
  type ImportedWorkspace,
} from '@aleph/shared'
import { isPlace } from './templates.js'

const SEARCH_KIND = 'search'

type Child = ImportedRow | ImportedPlace

/** A text the heading's line would read as a box or as tags, kept as text. */
function guarded(text: string): string {
  const start = text.replace(/^(\s*)(TODO|DONE)(?= |$)/u, `$1${ZWSP}$2`)
  return start.replace(/(^|[ \t])(:\S+:)$/u, `$1${ZWSP}$2`)
}

class OrgLines {
  readonly lines: string[] = []

  constructor(
    private readonly zone: string,
    private readonly fieldNames: ReadonlyMap<string, string>,
  ) {}

  heading(
    level: number,
    text: string,
    drawer: ReadonlyArray<readonly [string, string | null]> = [],
    task: ImportedRow['task'] = null,
    tags: readonly string[] = [],
  ): void {
    this.lines.push(`${'*'.repeat(level)}${headingLine(text, task, tags)}`)
    const keys = drawer.filter((k): k is [string, string] => k[1] !== null && k[1] !== '')
    if (keys.length > 0) this.lines.push(':PROPERTIES:', ...keys.map(([key, value]) => `:${key}: ${value}`), ':END:')
  }

  container(level: number, name: string, kind: string): void {
    this.heading(level, name, [['KIND', kind]])
  }

  child(level: number, child: Child): void {
    if (isPlace(child)) this.heading(level, formatOrgLink(child.place, child.label))
    else this.row(level, child)
  }

  row(level: number, row: ImportedRow): void {
    this.heading(
      level,
      guarded(row.text),
      [
        ['ID', row.id],
        ['CREATED', row.created === null ? null : formatOrgTimestamp(row.created, this.zone)],
        ['KIND', row.code !== null ? CODE_KIND : row.query !== null ? SEARCH_KIND : null],
        ['QUERY', row.query === null ? null : JSON.stringify(row.query)],
        ['TEMPLATE_TAG', row.template?.tag ?? null],
        ['TEMPLATE_SOURCE', row.template?.source ?? null],
        ['TEMPLATE_DELETED', links(row.declined)],
      ],
      row.task,
      row.tags,
    )
    if (row.code !== null) this.lines.push(...srcBlockLines(row.code.source, row.code.language))
    this.note(row.note)
    this.fields(level + 1, row.fields)
    for (const child of row.children) this.child(level + 1, child)
  }

  note(note: string): void {
    this.lines.push(...noteBodyLines(normalizeNote(note)))
  }

  fields(level: number, fields: readonly ImportedValues[]): void {
    if (fields.length === 0) return
    this.container(level, 'Properties', PROPERTIES_KIND)
    for (const { fieldId, values } of fields) {
      this.heading(level + 1, formatOrgLink(fieldId, this.fieldNames.get(fieldId) ?? ''))
      for (const value of values) {
        if (typeof value === 'string') this.heading(level + 2, guarded(value))
        else this.child(level + 2, value)
      }
    }
  }

  binding(level: number, fieldId: string): void {
    this.heading(level, formatOrgLink(fieldId, this.fieldNames.get(fieldId) ?? '', 'ref'))
  }

  tag(level: number, tag: ImportedTag): void {
    this.heading(level, tag.name, [
      ['ID', tag.id],
      ['EXTENDS', tag.extends.join(' ')],
      ['ICON', tag.icon],
      ['COLOR', tag.color],
    ])
    this.note(tag.note)
    if (tag.fieldIds.length > 0) this.container(level + 1, 'Fields', FIELDS_KIND)
    for (const id of tag.fieldIds) this.binding(level + 2, id)
    if (tag.template.length > 0) this.container(level + 1, 'Template', TEMPLATE_KIND)
    for (const child of tag.template) this.child(level + 2, child)
  }

  property(level: number, field: ImportedField): void {
    this.heading(level, field.name, [
      ['ID', field.id],
      ['TYPE', field.type],
      ['MULTI', String(field.multi)],
      ['VALUES', field.mode === 'freeform' ? null : field.mode],
      ['DEFAULT', field.defaultValue],
    ])
    this.note(field.note)
    if (field.pickTag !== null) {
      this.heading(level + 1, '', [
        ['KIND', SEARCH_KIND],
        ['QUERY', JSON.stringify({ filter: { kind: 'tag', op: 'has-any', tags: [field.pickTag] } })],
      ])
    }
    if (field.mode === 'fixed') this.options(level + 1, field.options)
  }

  options(level: number, options: readonly Child[]): void {
    this.container(level, 'Options', OPTIONS_KIND)
    for (const option of options) this.child(level + 1, option)
  }

  /** The days, each under its year and month: one the Calendar has already takes these rows after its own. */
  calendar(level: number, days: ReadonlyMap<string, ImportedDay>): void {
    let above = ''
    for (const [iso, day] of [...days].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
      const month = monthHeading(y, m)
      if (month !== above) {
        this.heading(level, String(y))
        this.heading(level + 1, month)
        above = month
      }
      this.heading(
        level + 2,
        dayHeading(y, m, d),
        [
          ['ID', dayBlockId(y, m, d)],
          ['TEMPLATE_DELETED', links(day.declined)],
        ],
        null,
        day.tags,
      )
      this.fields(level + 3, day.fields)
      for (const child of day.children) this.child(level + 3, child)
    }
  }
}

const links = (places: readonly ImportedPlace[]): string => places.map((p) => formatOrgLink(p.place, p.label)).join(' ')

// --- where the lines go -----------------------------------------------------------

interface Heading {
  line: number
  level: number
  id: string | null
  kind: string | null
  /** The line after the last of its section. */
  end: number
}

/** The headings of an org text. A line of code starting with a star is escaped, so every line that starts with stars and a space is one. */
function readHeadings(lines: readonly string[]): Heading[] {
  const out: Heading[] = []
  const open: Heading[] = []
  const closeTo = (level: number, line: number): void => {
    while (open.length > 0 && (open.at(-1)?.level ?? 0) >= level) {
      const closed = open.pop()
      if (closed !== undefined) closed.end = line
    }
  }
  let inDrawer = false
  for (const [i, line] of lines.entries()) {
    const stars = /^(\*+)(?: |$)/u.exec(line)
    const level = stars?.[1]?.length
    if (level !== undefined) {
      closeTo(level, i)
      const heading: Heading = { line: i, level, id: null, kind: null, end: lines.length }
      out.push(heading)
      open.push(heading)
      inDrawer = false
      continue
    }
    const last = out.at(-1)
    if (line === ':PROPERTIES:') inDrawer = true
    else if (line === ':END:') inDrawer = false
    else if (inDrawer && last !== undefined) {
      const key = /^:(ID|KIND): +(\S+)/u.exec(line)
      if (key?.[1] === 'ID') last.id = key[2] ?? null
      else if (key?.[1] === 'KIND') last.kind = key[2] ?? null
    }
  }
  return out
}

/** `text`, a workspace's joined org text, with the import in it. */
export function writeImport(text: string, ws: ImportedWorkspace, options: { zone: string; fieldNames: ReadonlyMap<string, string> }): string {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  const headings = readHeadings(lines)
  const names = new Map([...options.fieldNames, ...ws.fields.map((f) => [f.id, f.name] as const)])
  const added = new Map<number, string[]>()
  const under = (id: string, write: (out: OrgLines, level: number, section: Heading) => number | null): void => {
    const section = headings.find((h) => h.id === id)
    if (section === undefined) throw new Error(`The workspace has no heading ${id}.`)
    const out = new OrgLines(options.zone, names)
    const at = write(out, section.level + 1, section) ?? section.end
    if (out.lines.length > 0) added.set(at, [...(added.get(at) ?? []), ...out.lines])
  }
  /** Where a tag's or a property's own container of a kind ends, when it has one. */
  const containerIn = (section: Heading, kind: string): Heading | undefined =>
    headings.find((h) => h.kind === kind && h.level === section.level + 1 && h.line > section.line && h.line < section.end)

  const gained = new Map<string, string[]>()
  for (const { tagId, fieldId } of ws.bindings) gained.set(tagId, [...(gained.get(tagId) ?? []), fieldId])
  for (const [tagId, fieldIds] of gained) {
    under(tagId, (out, level, section) => {
      const own = containerIn(section, FIELDS_KIND)
      if (own === undefined) out.container(level, 'Fields', FIELDS_KIND)
      for (const id of fieldIds) out.binding(level + 1, id)
      return own?.end ?? null
    })
  }
  const gainedOptions = new Map<string, Child[]>()
  for (const { fieldId, option } of ws.options) gainedOptions.set(fieldId, [...(gainedOptions.get(fieldId) ?? []), option])
  for (const [fieldId, list] of gainedOptions) {
    under(fieldId, (out, level, section) => {
      const own = containerIn(section, OPTIONS_KIND)
      if (own === undefined) out.options(level, list)
      else for (const option of list) out.child(level + 1, option)
      return own?.end ?? null
    })
  }
  const write = (id: string, job: (out: OrgLines, level: number) => void): void => {
    under(id, (out, level) => {
      job(out, level)
      return null
    })
  }
  write(HOME_BLOCK_ID, (out, level) => {
    for (const row of ws.rows) out.child(level, row)
  })
  write(LIBRARY_BLOCK_ID, (out, level) => {
    for (const row of ws.library) out.row(level, row)
  })
  write(DAYS_BLOCK_ID, (out, level) => {
    out.calendar(level, ws.days)
  })
  write(TAGS_BLOCK_ID, (out, level) => {
    for (const tag of ws.tags) out.tag(level, tag)
  })
  write(PROPERTIES_BLOCK_ID, (out, level) => {
    for (const field of ws.fields) out.property(level, field)
  })

  const out: string[] = []
  for (let i = 0; i <= lines.length; i++) {
    out.push(...(added.get(i) ?? []))
    if (i < lines.length) out.push(lines[i] ?? '')
  }
  return `${out.join('\n')}\n`
}
