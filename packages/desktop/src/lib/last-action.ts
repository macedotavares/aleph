// The last action Repeat does again (backlog #144, docs/plans/repeat-last-action.md):
// the window's memory of the last tag added or taken off, the last node a row
// was moved to, the last day a row was brought back on and the last property
// set on a selection. In memory, one per
// renderer: never written to the files or the settings, as a view's transient
// state isn't. A relaunch forgets it, and each window remembers its own. The
// palette reads it when it opens, so nothing here announces a change.

import { MONTH_NAMES, displayTagName, formatDayLabel } from '@aleph/shared'

export type LastAction =
  | { kind: 'tag'; tag: string }
  | { kind: 'untag'; tag: string }
  /** `label` is the destination's name, read after the move; empty until then. */
  | { kind: 'move-to'; destinationId: string; label: string }
  | { kind: 'bring-back'; year: number; month: number; day: number }
  /**
   * A property set to a value on the rows' toolbar (#112, part 3): `name` and
   * `label` are the property's and the value's, as the toolbar showed them.
   */
  | { kind: 'field'; propertyId: string; name: string; value: string; refBlockId: string | null; label: string }

let current: LastAction | null = null

export function lastAction(): LastAction | null {
  return current
}

/** Remember `action` as the one Repeat does next. */
export function rememberAction(action: LastAction): void {
  current = action
}

/** Forget it: its tag or node is gone. */
export function forgetLastAction(): void {
  current = null
}

/** Name the node a Move to… remembered, once it is read: only while it is still the one remembered. */
export function nameLastDestination(destinationId: string, label: string): void {
  if (current?.kind !== 'move-to' || current.destinationId !== destinationId) return
  current = { ...current, label }
}

/** The palette's entry: "Repeat" and what it repeats. */
export function repeatName(action: LastAction): string {
  switch (action.kind) {
    case 'tag':
      return `Repeat: Add tag #${displayTagName(action.tag)}`
    case 'untag':
      return `Repeat: Remove tag #${displayTagName(action.tag)}`
    case 'move-to':
      return action.label === '' ? 'Repeat: Move to…' : `Repeat: Move to ${action.label}`
    case 'field':
      return `Repeat: Set ${action.name} to ${action.label}`
    case 'bring-back':
      return `Repeat: Bring back on ${formatDayLabel(action.day, MONTH_NAMES[action.month - 1] ?? '', action.year)}`
  }
}
