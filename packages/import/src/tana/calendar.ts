// Tana's journal in Aleph's Calendar. A day's rows go to the day. Aleph
// keeps nothing under a week, a month or a year, so what Tana holds there
// becomes a row named for it on its first day.

import { dayBlockId, formatDayLabel, MONTH_NAMES, present, type ImportedDay, type ImportedPlace, type ImportedRow, type ImportedValues } from '@aleph/shared'
import type { ImportNotes } from '../notes.js'
import { firstDay, readJournalDate } from './dates.js'
import type { TifNode } from './format.js'
import type { Declared } from './graph.js'
import type { Labels } from './labels.js'
import { hasContent, type Schema } from './schema.js'

/** What the outline makes of a journal part's rows and fields. */
interface RowMaker {
  readonly homed: Set<string>
  row: (d: Declared, parentId: string) => ImportedRow
  children: (node: TifNode, file: number, parentId: string) => Array<ImportedRow | ImportedPlace>
  fields: (node: TifNode, file: number, holderId: string) => ImportedValues[]
  wordsRow: (key: string, words: string) => ImportedRow
}

/** A day as a link names it. */
function dayTarget(iso: string): { id: string; label: string } {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return { id: dayBlockId(y, m, d), label: formatDayLabel(d, present(MONTH_NAMES[m - 1]), y) }
}

export class CalendarRows {
  readonly days = new Map<string, ImportedDay>()

  constructor(
    private readonly schema: Schema,
    private readonly labels: Labels,
    private readonly notes: ImportNotes,
    private readonly zone: string,
  ) {}

  /** A day of the Calendar, there from now on. */
  day(iso: string): ImportedDay {
    const day = this.days.get(iso) ?? { tags: [], fields: [], children: [], declined: [] }
    this.days.set(iso, day)
    return day
  }

  /** A day as a link names it, there from now on. */
  link(iso: string): { id: string; label: string } {
    this.day(iso)
    return dayTarget(iso)
  }

  /** The day a journal part stands for or starts on, there to be linked; null for any other node, and for a period with a row of its own. */
  dayOf(d: Declared): { id: string; label: string } | null {
    const at = this.dateOf(d)
    if (at === null || (at.period && this.holdsRows(d))) return null
    this.day(at.iso)
    const target = dayTarget(at.iso)
    return at.period ? { ...target, label: this.labels.of(d.node, d.file) } : target
  }

  /** Puts a journal part's rows in the Calendar. False for one that names no day, which stays a row. */
  take(d: Declared, outline: RowMaker): boolean {
    const at = this.dateOf(d)
    if (at === null) return false
    const day = this.day(at.iso)
    const { id } = dayTarget(at.iso)
    outline.homed.add(d.blockId)
    if (at.period) {
      if (this.holdsRows(d)) {
        day.children.push({ ...outline.row(d, id), tags: this.ownTags(d) })
        this.notes.add('period', this.labels.of(d.node, d.file))
      } else outline.children(d.node, d.file, id)
      return true
    }
    for (const tag of this.ownTags(d)) if (!day.tags.includes(tag)) day.tags.push(tag)
    for (const field of outline.fields(d.node, d.file, id)) {
      const held = day.fields.find((f) => f.fieldId === field.fieldId)
      if (held === undefined) day.fields.push(field)
      else held.values.push(...field.values)
    }
    day.children.push(...outline.children(d.node, d.file, id))
    if (d.node.description !== undefined && d.node.description !== '') day.children.unshift(outline.wordsRow(`${d.key}/description`, d.node.description))
    return true
  }

  private dateOf(d: Declared): { iso: string; period: boolean } | null {
    const { type, date: text, granularity } = d.node
    if (type !== 'journalPart' || text === undefined) return null
    if (granularity !== undefined && !['day', 'week', 'month', 'year'].includes(granularity)) return null
    const date = readJournalDate(text, granularity, this.zone)
    return date === null ? null : { iso: firstDay(date), period: date.period !== 'day' }
  }

  /** Whether a period holds more than the days in it. */
  private holdsRows(d: Declared): boolean {
    const rows = (d.node.children ?? []).filter((c) => c.type !== 'journalPart')
    return hasContent({ ...d.node, type: 'node', children: rows, tags: [] })
  }

  /** A day's tags, without the one Tana puts on every day or week. */
  private ownTags(d: Declared): string[] {
    const builtIn = (d.node.tags ?? []).flatMap((ref) => {
      const tag = this.schema.tag(ref, d.file)
      const base = tag?.definitions.some((x) => (x.node.baseTypes ?? []).some((b) => b === 'day' || b === 'week')) === true
      return tag !== null && (base || ['day', 'week', 'month', 'year'].includes(tag.name)) ? [tag.name] : []
    })
    return this.schema.tagNames(d.node, d.file).filter((name) => !builtIn.includes(name))
  }
}
