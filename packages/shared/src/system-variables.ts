// System variables (docs/plans/system-variables.md): values Aleph knows
// without the user typing them. A field can be set by one live, and a
// default can copy one when a tag goes on. A new variable, or a new use, is
// an entry here and a branch in `resolveSystemVariable`.

import type { DateValue } from './date-value.js'
import type { PrimitiveType } from './types/block.js'

export type SystemVariableId = 'created' | 'edited' | 'done' | 'today' | 'now'

export interface SystemVariable {
  id: SystemVariableId
  label: string
  /** The field type it fills. */
  type: PrimitiveType
  /** A field can be set by it, shown live and never written. */
  live: boolean
  /** A default can copy it, written once as an ordinary value. */
  copies: boolean
}

export const SYSTEM_VARIABLES: readonly SystemVariable[] = [
  { id: 'created', label: 'Block created', type: 'date', live: true, copies: true },
  // Copied once it would be the moment the tag went on, which Now says.
  { id: 'edited', label: 'Last edited', type: 'date', live: true, copies: false },
  // When the block's task was ticked: its CLOSED line. Copied once it would
  // be empty, since a tag goes on an open task.
  { id: 'done', label: 'Task done', type: 'date', live: true, copies: false },
  // Live it would be every block's today, which says nothing about the block.
  { id: 'today', label: 'Today', type: 'date', live: false, copies: true },
  { id: 'now', label: 'Now', type: 'date', live: false, copies: true },
]

export function systemVariable(id: string | null | undefined): SystemVariable | null {
  return SYSTEM_VARIABLES.find(v => v.id === id) ?? null
}

/** The variables a field of `type` can be set by. */
export function liveVariablesFor(type: PrimitiveType): SystemVariable[] {
  return SYSTEM_VARIABLES.filter(v => v.live && v.type === type)
}

/** The variables a default of a field of `type` can copy. */
export function defaultVariablesFor(type: PrimitiveType): SystemVariable[] {
  return SYSTEM_VARIABLES.filter(v => v.copies && v.type === type)
}

/** What a variable reads from: the block's own times, and the clock. */
export interface SystemVariableContext {
  createdAt: number
  updatedAt: number
  /** When its task was ticked; null while it's open, or no task. */
  closedAt: number | null
  now: Date
}

function moment(d: Date): DateValue {
  return {
    start: { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), time: { h: d.getHours(), min: d.getMinutes() } },
    end: null,
  }
}

/** A variable's value for one block, now; null when the block has none (an open task's done). */
export function resolveSystemVariable(id: SystemVariableId, ctx: SystemVariableContext): DateValue | null {
  switch (id) {
    case 'created':
      return moment(new Date(ctx.createdAt))
    case 'edited':
      return moment(new Date(ctx.updatedAt))
    case 'done':
      return ctx.closedAt === null ? null : moment(new Date(ctx.closedAt))
    case 'now':
      return moment(ctx.now)
    case 'today': {
      const d = ctx.now
      return { start: { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), time: null }, end: null }
    }
  }
}
